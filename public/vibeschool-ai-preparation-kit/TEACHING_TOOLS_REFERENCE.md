# Native adjustable teaching models

The current protocol combines 34 entries from TeachingToolModels.mjs with 10 additional DEMO_RANGES entries from LiveSlideProtocol.ts. All controls use integers. Ranges are inclusive. These are protocol-registered models, not a claim that every V3 Studio UI import/edit path has been accepted.

| Kind | Model | a (range) | b (range) | Initial a, b |
|---|---|---|---|---|
| `counter-groups` | Counters | Group A: 0–24 | Group B: 0–24 | 3, 5 |
| `base-ten-blocks` | Base-ten blocks | Tens: 0–9 | Ones: 0–9 | 2, 4 |
| `times-array` | Multiplication array | Rows: 1–10 | Columns: 1–10 | 3, 4 |
| `equal-groups` | Division into groups | Counters: 0–36 | Groups: 1–9 | 14, 4 |
| `percent-grid` | Percentage grid | Shaded squares: 0–100 | Unused: 0–0 | 35, 0 |
| `rectangle-area` | Rectangle area and perimeter | Width (cm): 1–12 | Height (cm): 1–8 | 7, 4 |
| `triangle-area` | Triangle area | Base (cm): 1–12 | Height (cm): 1–8 | 8, 5 |
| `regular-polygon` | Regular polygons | Sides: 3–12 | Rotation (°): 0–359 | 5, 0 |
| `bar-comparison` | Bar chart comparison | Category A: 0–20 | Category B: 0–20 | 7, 12 |
| `linear-graph` | Linear graph | Gradient: -4–4 | y-intercept: -4–4 | 2, 1 |
| `clock-elapsed` | Elapsed time | Start (minutes after midnight): 0–1439 | Minutes elapsed: 0–720 | 540, 45 |
| `fraction-equivalence` | Equivalent fractions | Shaded fifths: 1–5 | Scale factor: 1–5 | 2, 3 |
| `change-calculator` | Money and change | Cash paid (KSh): 0–500 | Price (KSh): 0–500 | 100, 65 |
| `mass-scale` | Weighing scale | Left mass (g): 0–100 | Right mass (g): 0–100 | 30, 50 |
| `volume-cylinder` | Measuring cylinder | Volume (mL): 0–100 | Unused: 0–0 | 60, 0 |
| `thermometer` | Thermometer | Temperature (°C): -20–50 | Unused: 0–0 | 25, 0 |
| `water-states` | States of water | Temperature (°C): -20–120 | Unused: 0–0 | 30, 0 |
| `shadow-length` | Shadow length | Object height (m): 1–10 | Sun elevation (°): 15–90 | 2, 45 |
| `magnification` | Microscope magnification | Eyepiece magnification: 5–20 | Objective magnification: 4–40 | 10, 4 |
| `buoyancy` | Floating and sinking | Object density (kg/m³): 200–1600 | Liquid density (kg/m³): 700–1300 | 700, 1000 |
| `ohms-law` | Ohm’s law | Voltage (V): 0–24 | Resistance (Ω): 1–24 | 6, 3 |
| `electrical-power` | Electrical power | Voltage (V): 0–24 | Current (A): 0–10 | 9, 2 |
| `ideal-pulley` | Ideal pulley | Load (N): 0–200 | Supporting rope segments: 1–4 | 100, 2 |
| `pendulum-period` | Pendulum period | Length (cm): 10–150 | Amplitude (°): 0–15 | 80, 10 |
| `average-speed` | Average speed | Distance (m): 0–120 | Time (s): 1–60 | 60, 12 |
| `compass-bearing` | Compass bearings | Bearing clockwise from north (°): 0–359 | Unused: 0–0 | 45, 0 |
| `population-density` | Population density | Population: 0–5000 | Area (km²): 1–100 | 1200, 20 |
| `rainfall-total` | Rainfall comparison | Month A (mm): 0–300 | Month B (mm): 0–300 | 80, 120 |
| `budget-balance` | Budget balance | Income (KSh): 0–10000 | Expenses (KSh): 0–10000 | 5000, 3500 |
| `business-profit` | Profit and loss | Revenue (KSh): 0–10000 | Total costs (KSh): 0–10000 | 8000, 6000 |
| `unit-price` | Unit price | Total price (KSh): 0–1000 | Quantity: 1–24 | 240, 6 |
| `lap-distance` | Lap distance | Track length (m): 50–400 | Laps: 1–20 | 400, 3 |
| `rhythm-beats` | Rhythm and tempo | Beats in the phrase: 1–16 | Tempo (beats/min): 30–220 | 8, 120 |
| `irrigation-water` | Irrigation water | Plants: 1–20 | Water per plant (L): 1–10 | 8, 2 |
| `clock` | Clock | Hour: 1–12 | Minute: 0–59 | 3, 30 |
| `fraction-circle` | Fraction circle | Shaded parts: 0–12 | Total parts: 1–12 | 2, 4 |
| `fraction-bars` | Fraction bars | Shaded parts: 0–12 | Total parts: 1–12 | 2, 4 |
| `number-line` | Number line | Start: -10–10 | End: -10–10 | -3, 4 |
| `ruler` | Ruler | Start (cm): 0–10 | End (cm): 0–10 | 2, 7 |
| `coordinate-grid` | Coordinate grid | x: -4–4 | y: -4–4 | 2, 3 |
| `protractor` | Protractor | Angle (degrees): 0–180 | Unused: 0–0 | 60, 0 |
| `electric-circuit` | Electric circuit | Switch (0 open, 1 closed): 0–1 | Cells: 1–3 | 0, 1 |
| `lever-balance` | Lever balance | Left force (N): 1–10 | Right force (N): 1–10 | 6, 4 |
| `map-scale` | Map scale | Map distance (cm): 1–12 | Scale (km per cm): 1–10 | 5, 2 |

Fraction circle and fraction bars also require `a <= b`. For a single model, use the `VSLIDEDEMO1:` body encoding. For up to four models on one slide, use `VSLIDEMULTIDEMO1:`. See AI_INSTRUCTIONS.md.

Source snapshot: `ba22e6b3feb5713ed64161dc470f67fe83de0e85`. Registry values transcribed from `components/live-classroom/TeachingToolModels.mjs` and `components/live-classroom/LiveSlideProtocol.ts`.
