// Keep the latest SN and SI grids active and place superseded editions in the pricing archive.
window.AccumulatorQuotes = [
  {
    "id": "sn",
    "asOf": "2026-12-07",
    "label": "SN",
    "guarantees": [1, 2, 3],
    "rows": [
      {"months": 12, "ko": 130, "strikes": [88.75, 89.59, 90.66], "days": 251},
      {"months": 12, "ko": 125, "strikes": [87.47, 88.67, 90.09], "days": 251},
      {"months": 12, "ko": 120, "strikes": [86.4, 88.15, 90.01], "days": 251},
      {"months": 12, "ko": 115, "strikes": [85.98, 88.5, 90.84], "days": 251},
      {"months": 12, "ko": 110, "strikes": [87.24, 90.84, 93.52], "days": 251},
      {"months": 12, "ko": 105, "strikes": [93.75, 97.48, 99.71], "days": 251},
      {"months": 9, "ko": 130, "strikes": [92.04, 93.01, 94.23], "days": 187},
      {"months": 9, "ko": 125, "strikes": [90.8, 92.17, 93.73], "days": 187},
      {"months": 9, "ko": 120, "strikes": [89.74, 91.67, 93.64], "days": 187},
      {"months": 9, "ko": 115, "strikes": [89.23, 91.94, 94.33], "days": 187},
      {"months": 9, "ko": 110, "strikes": [90.15, 93.78, 96.55], "days": 187},
      {"months": 9, "ko": 105, "strikes": [95.92, 99.7, null], "days": 187, "missing": [null, null, "No quote"]},
      {"months": 6, "ko": 130, "strikes": [95.84, 97.19], "days": 124, "guarantees": [1, 2]},
      {"months": 6, "ko": 125, "strikes": [94.71, 96.5], "days": 124, "guarantees": [1, 2]},
      {"months": 6, "ko": 120, "strikes": [93.72, 96.11], "days": 124, "guarantees": [1, 2]},
      {"months": 6, "ko": 115, "strikes": [93.16, 96.3], "days": 124, "guarantees": [1, 2]},
      {"months": 6, "ko": 110, "strikes": [93.98, 97.81], "days": 124, "guarantees": [1, 2]},
      {"months": 6, "ko": 105, "strikes": [98.45, null], "days": 124, "guarantees": [1, 2], "missing": [null, "No quote"]},
      {"months": 3, "ko": 130, "strikes": [null], "days": 61, "guarantees": [1], "missing": ["No quote"]},
      {"months": 3, "ko": 125, "strikes": [99.75], "days": 61, "guarantees": [1]},
      {"months": 3, "ko": 120, "strikes": [99.04], "days": 61, "guarantees": [1]},
      {"months": 3, "ko": 115, "strikes": [98.58], "days": 61, "guarantees": [1]},
      {"months": 3, "ko": 110, "strikes": [99.05], "days": 61, "guarantees": [1]},
      {"months": 3, "ko": 105, "strikes": [null], "days": 61, "guarantees": [1], "missing": ["No quote"]}
    ]
  },
  {
    "id": "si",
    "asOf": "2026-11-24",
    "label": "OCBC SI",
    "guarantees": [
      1,
      2,
      3
    ],
    "rows": [
      {
        "months": 9,
        "ko": 130,
        "strikes": [
          null,
          null,
          null
        ]
      },
      {
        "months": 9,
        "ko": 120,
        "strikes": [
          95.89,
          96.89,
          98.25
        ],
        "days": 186
      },
      {
        "months": 9,
        "ko": 110,
        "strikes": [
          96.08,
          97.98,
          null
        ],
        "days": 186
      },
      {
        "months": 9,
        "ko": 105,
        "strikes": [
          null,
          null,
          null
        ]
      },
      {
        "months": 6,
        "ko": 130,
        "strikes": [
          null,
          null,
          null
        ]
      },
      {
        "months": 6,
        "ko": 120,
        "strikes": [
          98.3,
          null,
          null
        ],
        "days": 123
      },
      {
        "months": 6,
        "ko": 110,
        "strikes": [
          98.13,
          null,
          null
        ],
        "days": 123
      },
      {
        "months": 6,
        "ko": 105,
        "strikes": [
          null,
          null,
          null
        ]
      },
      {
        "months": 3,
        "ko": 120,
        "strikes": [
          null,
          null,
          null
        ],
        "missing": [
          "No strike supplied",
          "No strike supplied",
          "Not shown"
        ]
      },
      {
        "months": 3,
        "ko": 110,
        "strikes": [
          null,
          null,
          null
        ],
        "missing": [
          "No strike supplied",
          "No strike supplied",
          "Not shown"
        ]
      },
      {
        "months": 3,
        "ko": 105,
        "strikes": [
          null,
          null,
          null
        ],
        "missing": [
          "No strike supplied",
          "No strike supplied",
          "Not shown"
        ]
      }
    ],
    "guaranteeDays": {
      "6": [
        21
      ],
      "9": [
        21,
        40,
        61
      ]
    }
  }
];
