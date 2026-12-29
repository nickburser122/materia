# Materia

A calm stock ledger. Add items with a price, stock and what was dispensed; see what is left and what it is worth. Based on https://github.com/nickburser122/materia.

Open `index.html` or serve the project root. No build, account or external requests. Not deployed; no public URL yet.

## How it works

- **Value**: `Left = Stock − Dispensed`, `Value = Price × Left`. Both update as you type, per row and in total. Totals follow the filter.
- **Stock meaning**: if your stock number is already what remains, choose Columns → "The stock number is: What is left". Dispensed is then not subtracted again.
- **Add**: type a name, Enter, price, Enter, stock, Enter, dispensed, Enter. Ctrl/Cmd+Enter adds straight away. Use × for one item held at several prices.
- **Dispense or receive**: the arrow button on each row. It shows what will be left before you confirm, and can be undone.
- **Quick sums**: type `+20` in a number to add to it, or `860+20`.
- **Import**: choose or drop XLSX, XLS, XLSM, ODS or CSV, or paste rows from a spreadsheet anywhere on the page. Columns are matched automatically (English and Arabic). Sheet, header row, column mapping, duplicate and blank-name options are under "Columns and options".
- **Columns**: rename any column; ID No., ID Vol., Class and Budget class are optional. Class columns are off for new ledgers and stay on for ledgers saved by earlier versions.
- **Also**: multiple ledgers, JSON backup and restore, sorting, filter, duplicate and incomplete-row checks, over-dispensed warning, undo/redo, print with running or page totals, XLSX export with a Summary sheet, light/dark/system themes, offline use, Arabic digits.

## Files

`css/style.css`, `js/app.js`, `favicon.svg`, `fonts/`, `js/vendor/xlsx.full.min.js` (SheetJS 0.18.5), `sw.js` (offline cache).

## Storage

Data stays in this browser. Keys are unchanged from the original: `materia.v1`, `materia.v1.<id>`, `materia.active`, `materia.theme`. Ledgers gain an optional `held` flag (stock is already what is left). There is no sync between devices; back up from Ledgers before changing browser or address.

## Possible next steps

Currency symbol, low-stock alerts, dated dispensing history.
