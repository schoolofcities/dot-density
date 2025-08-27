export const colorSchemes = {
    people: {
        light: [0, 0, 0],
        dark: [255, 255, 255],
    },
    gender: {
        m: [111, 199, 234], // male
        f: [220, 70, 51], // female
        o: [208, 209, 217, 0], // undefined
        unknown: [208, 209, 217, 0],

    },
    ethnicity: {
        a: [111, 199, 234], // arab
        wa: [111, 199, 234], // west asian
        sa: [241, 197, 0], // south asian
        sea: [220, 70, 51], // southeast asian
        ea: [171, 19, 104], // east asian
        la: [141, 191, 46], // latinx
        m: [13, 83, 77], // mixed
        i: [109, 36, 122], // indigenous
        b: [0, 127, 163], // black
        w: [191, 191, 191], // white
        o: [255, 255, 255, 0], // other
        unknown: [208, 209, 217, 0],
    },
    income: {
        "no_income": [191, 191, 191],
        "under_30k": [110, 77, 142],
        "30k_60k": [64, 144, 177],
        "60k_90k": [44, 99, 97],
        "90k_150k": [0, 161, 137],
        "over_150k": [141, 191, 46],
        "unknown": [208, 209, 217, 0],
    },
    immigration: {
        non_immigrant: [191, 191, 191],
        before_1990: [111, 199, 234],
        "1991_2000": [64, 144, 177],
        "2001_2010": [0, 161, 137],
        "2011_2021": [241, 197, 0],
        unknown: [208, 209, 217, 0],
    },
    journey_mode: {
        car: [171, 19, 104], // car
        public_transit: [111, 199, 234], // transit
        walked: [141, 191, 46], // walk
        bicycle: [241, 197, 0], // bike
        other: [220, 70, 15], // other
        no_journey: [191,191,191],
        unknown: [208, 209, 217, 0],

    },
    commute_time: {
        "15_less": [111, 199, 234], // 0-14 minutes
        "15_29": [80, 168, 195], // 15-29 minutes
        "30_44": [147, 118, 168], // 30-44 minutes
        "45_59": [194, 65, 118], // 45-59 minutes
        "60_plus": [220, 70, 51], // 60-89 minutes
        no_journey: [191, 191, 191, 0],
        unknown: [208, 209, 217, 0],
    },
    age: {
        "0_19": [241, 197, 0],
        "20_39": [171, 19, 104],
        "40_64": [141, 191, 46],
        "65plus": [111, 199, 234],
        unknown: [208, 209, 217, 0],
    }
};