# SKPOM Predictive Maintenance Dashboard

Interactive dashboard for the monthly consultant alarm levels at Sungai Kachur Palm Oil Mill.
It is built from the Google Sheet "SKPOM_PDM Monthly Alarm Trend" (sheets: Monthly Alarm Trend, Diagnosis & Action Plan).

Open `index.html` through any web server (GitHub Pages works). No install and no build step.

## What it shows
- Process-line map: all machines under their stations, coloured by the consultant's alarm level for the chosen month.
- Level counts that also work as filters, plus a search box.
- Machine file: alarm history, consultant diagnosis and recommended actions, and the mill's corrective action.
- Tables for alarm history and the diagnosis and action plan, and a month-by-month comparison chart.

## Update every month
1. Add the new month to the Google Sheet as you do now.
2. File > Download > Microsoft Excel (.xlsx).
3. Either drop the file on the dashboard (or use "Load updated Excel") to see it right away in your own browser, or
   rebuild the published data: `node tools/build-data.js path/to/file.xlsx`, then commit and push `data.js`.

## Recording the mill's corrective action
"Record action" on a Level 3 or 4 machine saves in your browser only. Use "Export Excel" to get a file with those
actions in the same layout as the sheet, and paste them back into the Google Sheet.

## Notes
- Alarm levels and diagnosis text are the consultant's, shown exactly as entered. The dashboard only counts them.
- The consultant report asks that its content is kept confidential. Keep this repository private unless the
  consultant has agreed otherwise.
- `lib/` holds Chart.js and SheetJS so the page needs no internet access (only the font is loaded from Google Fonts).
