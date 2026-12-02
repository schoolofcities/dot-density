<script>
    // Full-screen, chrome-free fly-through of the dot density map.
    // Lives at src/routes/flythrough/+page.svelte  →  /flythrough

    import { onMount, onDestroy } from "svelte";
    import { fade } from "svelte/transition";
    import { base } from "$app/paths";
    import maplibregl from "maplibre-gl";
    import Papa from "papaparse";
    import { MapboxOverlay } from "@deck.gl/mapbox";
    import { PointCloudLayer, TextLayer } from "@deck.gl/layers";
    import { colorSchemes } from "$lib/colorSchemes.js";
    import "maplibre-gl/dist/maplibre-gl.css";
    import "../../assets/styles.css"; // needed for the .invert-basemap dark mode

    import basemapLayers from "$lib/basemapLayersFly.json";
    import placeLabels from "$lib/placeLabels.json";

    // ---------- Settings ----------
    const CSV_URL = `${base}/pp-to-10m-income-edit-3.csv`;
    const TOUR_URL = `${base}/tour-path.geojson`;

    const DARK_MODE = true;
    const POINT_SIZE = 0.4; // set this to your PointSizeSlider's minimum
    const SHOW_PLACE_LABELS = false; // place-name labels drawn on the data
    const FIELD = "people"; // which colour scheme to use

    const TOUR_SPEED = 1000; // metres per second along the ground
    const LOOK_AHEAD = 900; // metres ahead the camera aims at
    const TURN_SMOOTHING = 1; // lower = lazier, smoother turns
    const TOUR_ZOOM = 14; // set to null to keep the current zoom
    const TOUR_PITCH =85;
    const FALLBACK_SPIN = 2; // deg/sec slow spin if no tour path is found

    // ---------- State ----------
    let map;
    let deckOverlay;
    let pointData = [];
    let zoomFactor = 1;
    let currentZoom = 0;
    let ready = false;
    let rafId;

    let tourPath = null;
    let tourCum = [];
    let tourLength = 0;
    let tourDistance = 0;
    let tourBearing = 0;
    let lastFrameTime = null;

    // ---------- Layers ----------
    function createPointCloudLayer() {
        return new PointCloudLayer({
            id: "point-cloud-layer",
            data: pointData,
            getPosition: (d) => [d.coordinates[0], d.coordinates[1], d.height * 2000],
            getColor: (d) => {
                if (FIELD === "people") {
                    return DARK_MODE
                        ? [...colorSchemes.people.dark]
                        : [...colorSchemes.people.light];
                }
                const scheme = colorSchemes[FIELD];
                return scheme[d[FIELD]] || scheme.default;
            },
            pointSize: POINT_SIZE * zoomFactor,
            opacity: 1,
            material: { ambient: 0.8 },
        });
    }

    function createTextLayer() {
        return new TextLayer({
            id: "place-labels",
            data: placeLabels,
            visible: SHOW_PLACE_LABELS && currentZoom >= 12 && currentZoom <= 14,
            getPosition: (d) => [d.coordinates[0], d.coordinates[1], 100],
            getText: (d) => {
                const name = d.name.toUpperCase();
                const max = 12;
                if (name.length <= max) return name;
                const idx = name.lastIndexOf(" ", max);
                return idx > 0
                    ? name.slice(0, idx) + "\n" + name.slice(idx + 1)
                    : name.slice(0, max) + "\n" + name.slice(max);
            },
            getSize: 13,
            getColor: DARK_MODE ? [240, 240, 240, 100] : [0, 0, 0, 100],
            getTextAnchor: "middle",
            getAlignmentBaseline: "center",
            fontFamily: "Open Sans Regular, sans-serif",
            sizeUnits: "pixels",
            fontSettings: { sdf: true },
            outlineWidth: 3,
            outlineColor: DARK_MODE ? [0, 0, 0, 100] : [255, 255, 255, 100],
        });
    }

    function updateLayers() {
        if (deckOverlay && pointData.length) {
            deckOverlay.setProps({ layers: [createPointCloudLayer(), createTextLayer()] });
        }
    }

    function calculateZoomFactor(zoom) {
        return Math.pow(2, (zoom - 10.887) * 0.38);
    }

    // ---------- Path maths ----------
    const toRad = (d) => (d * Math.PI) / 180;

    function haversine(a, b) {
        const dLat = toRad(b[1] - a[1]);
        const dLng = toRad(b[0] - a[0]);
        const h =
            Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLng / 2) ** 2;
        return 2 * 6371000 * Math.asin(Math.sqrt(h));
    }

    function bearingBetween(a, b) {
        const y = Math.sin(toRad(b[0] - a[0])) * Math.cos(toRad(b[1]));
        const x =
            Math.cos(toRad(a[1])) * Math.sin(toRad(b[1])) -
            Math.sin(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.cos(toRad(b[0] - a[0]));
        return (Math.atan2(y, x) * 180) / Math.PI;
    }

    function angleLerp(from, to, t) {
        const diff = ((to - from + 540) % 360) - 180;
        return from + diff * t;
    }

    function coordsFromGeoJSON(gj) {
        const geom = gj.type === "FeatureCollection" ? gj.features[0].geometry
            : gj.type === "Feature" ? gj.geometry
            : gj;
        if (geom.type === "LineString") return geom.coordinates;
        if (geom.type === "MultiLineString") return geom.coordinates.flat();
        throw new Error("Tour path must be a LineString or MultiLineString");
    }

    function setTourPath(coords) {
        const first = coords[0];
        const last = coords[coords.length - 1];
        const closed = first[0] === last[0] && first[1] === last[1];
        tourPath = closed ? coords : coords.concat(coords.slice(0, -1).reverse());
        tourCum = [0];
        for (let i = 1; i < tourPath.length; i++) {
            tourCum.push(tourCum[i - 1] + haversine(tourPath[i - 1], tourPath[i]));
        }
        tourLength = tourCum[tourCum.length - 1];
    }

    function pointAt(dist) {
        const d = ((dist % tourLength) + tourLength) % tourLength;
        let i = 1;
        while (i < tourCum.length - 1 && tourCum[i] < d) i++;
        const segLen = tourCum[i] - tourCum[i - 1];
        const t = segLen ? (d - tourCum[i - 1]) / segLen : 0;
        const a = tourPath[i - 1];
        const b = tourPath[i];
        const pos = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        if (a.length > 2 && b.length > 2) pos.push(a[2] + (b[2] - a[2]) * t);
        return pos;
    }

    // Camera altitude (m) → MapLibre zoom for the current viewport
    function zoomForAltitude(altitude, lat, pitch) {
        const fov = toRad(map?.transform?.fov ?? 36.87);
        const height = map ? map.getCanvas().clientHeight : window.innerHeight;
        const verticalPx = ((0.5 * height) / Math.tan(fov / 2)) * Math.cos(toRad(pitch));
        const earth = 40075016.686 * Math.cos(toRad(lat));
        return Math.log2((earth * verticalPx) / (512 * Math.max(altitude, 1)));
    }

    function zoomAt(pos) {
        return pos.length > 2 ? zoomForAltitude(pos[2], pos[1], TOUR_PITCH) : TOUR_ZOOM;
    }

    // ---------- Animation ----------
    function frame(now) {
        if (!map) return;
        if (lastFrameTime === null) lastFrameTime = now;
        const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
        lastFrameTime = now;

        if (tourPath) {
            tourDistance += TOUR_SPEED * dt;
            const pos = pointAt(tourDistance);
            const target = bearingBetween(pos, pointAt(tourDistance + LOOK_AHEAD));
            tourBearing = angleLerp(tourBearing, target, 1 - Math.exp(-TURN_SMOOTHING * dt));
            map.jumpTo({ center: [pos[0], pos[1]], bearing: tourBearing, zoom: zoomAt(pos) });
        } else {
            map.setBearing(map.getBearing() + FALLBACK_SPIN * dt);
        }
        rafId = requestAnimationFrame(frame);
    }

    // Browser full screen needs a user gesture, so offer it on F / double-click
    function enterFullscreen() {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    }
    function onKey(e) {
        if (e.key === "f" || e.key === "F") enterFullscreen();
    }

    onMount(async () => {
        // Load the path first so the map can open already on it
        try {
            const res = await fetch(TOUR_URL);
            setTourPath(coordsFromGeoJSON(await res.json()));
        } catch (err) {
            console.warn("No tour path loaded, falling back to a slow spin:", err);
        }

        const start = tourPath ? pointAt(0) : [-79.3559225, 43.7138077];
        if (tourPath) tourBearing = bearingBetween(start, pointAt(LOOK_AHEAD));

        map = new maplibregl.Map({
            container: "map",
            style: {
                version: 8,
                glyphs: "https://schoolofcities.github.io/fonts/fonts/{fontstack}/{range}.pbf",
                sources: {
                    osm: {
                        type: "vector",
                        tiles: ["https://vector.openstreetmap.org/shortbread_v1/{z}/{x}/{y}.mvt"],
                    },
                },
                layers: basemapLayers,
            },
            center: [start[0], start[1]],
            zoom: tourPath ? zoomAt(start) : 10.5,
            pitch: TOUR_PITCH,
            maxPitch: 80,
            bearing: tourBearing,
            maxBounds: [
                [-80.1, 43.3],
                [-78.5, 44.1],
            ],
            interactive: false, // pure fly-through: no drag, zoom or rotate
            attributionControl: false, // see note: OSM attribution is required if published
        });

        map.on("load", async () => {
            const response = await fetch(CSV_URL);
            const { data: csvData } = Papa.parse(await response.text(), {
                header: true,
                skipEmptyLines: true,
            });

            pointData = csvData.map((row) => ({
                coordinates: [
                    parseFloat(row.longitude || row.lon || row.lng),
                    parseFloat(row.latitude || row.lat),
                ],
                height: parseFloat(row.height || 0),
                [FIELD]: row[FIELD] || "unknown",
            }));

            zoomFactor = calculateZoomFactor(map.getZoom());
            currentZoom = map.getZoom();

            deckOverlay = new MapboxOverlay({ layers: [] });
            map.addControl(deckOverlay);
            updateLayers();

            map.on("zoom", () => {
                const z = map.getZoom();
                const zf = calculateZoomFactor(z);
                const labelsWere = currentZoom >= 12 && currentZoom <= 14;
                const labelsNow = z >= 12 && z <= 14;
                currentZoom = z;
                if (Math.abs(zf - zoomFactor) > 0.01 || labelsWere !== labelsNow) {
                    zoomFactor = zf;
                    updateLayers();
                }
            });

            ready = true;
            rafId = requestAnimationFrame(frame);
        });
    });

    onDestroy(() => {
        if (rafId) cancelAnimationFrame(rafId);
        map?.remove();
    });
</script>

<svelte:window on:keydown={onKey} />

<div
    id="map"
    class="flythrough-map"
    class:invert-basemap={DARK_MODE}
    class:ready
    on:dblclick={enterFullscreen}
></div>

<!-- Same look as $lib/Loading.svelte, but white and with no background.
     Kept outside #map so it isn't hidden by the map's fade-in or given MapLibre's font. -->
{#if !ready}
    <div class="fly-loading" out:fade={{ duration: 600 }}>
        <div class="fly-loading-circle"></div>
        <div class="fly-loading-message">Loading data...</div>
    </div>
{/if}

<style>
    :global(html),
    :global(body) {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #000;
    }

    /* id + class beats the main page's #map rules in styles.css */
    #map.flythrough-map {
        position: fixed;
        inset: 0;
        width: 100vw;
        height: 100vh;
        margin: 0;
        border: 0;
        cursor: none;
        opacity: 0;
        transition: opacity 1.5s ease;
    }

    #map.flythrough-map.ready {
        opacity: 1;
    }

    /* ---------- Loading indicator (white on the black screen) ---------- */
    .fly-loading {
        position: fixed;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        z-index: 10;
        pointer-events: none;
        background: none;
    }

    .fly-loading-circle {
        width: 32px;
        height: 32px;
        border: 1.5px solid #fff;
        border-radius: 50%;
        margin-bottom: 16px;
    }

    .fly-loading-message {
        color: #fff;
        font-family: "Open Sans", sans-serif;
        font-size: 1em;
        letter-spacing: 0.05em;
        text-align: center;
    }

    /* Belt and braces: no MapLibre UI of any kind */
    #map.flythrough-map :global(.maplibregl-ctrl),
    #map.flythrough-map :global(.maplibregl-ctrl-attrib),
    #map.flythrough-map :global(.maplibregl-ctrl-logo) {
        display: none !important;
    }
</style>