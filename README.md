<img src="icons/icon128.png" width="64" alt="Extension Icon">

# Google Calendar Title Presets & Day Colors

English | [繁體中文](./README.zh-TW.md)

A lightweight Chrome Extension (Manifest V3) that adds a preset dropdown menu to Google Calendar's title field and lets you manually color any individual day cell.

## Features

- **Title Preset Dropdown**: Click the "Add title" input in Google Calendar (both the quick-create popup and full edit page) to pick from your preset titles—or type freely (the dropdown filters as you type and auto-hides when typing custom titles).
- **Manual Day-Cell Coloring**: Hover over any day cell in Google Calendar and click the circular palette button in the top-right corner to fill the entire cell with one of 10 soft preset colors, any custom color, or clear it.
- **Automatic Bilingual UI (EN / 繁體中文)**: Uses Chrome's native `_locales` (`en` and `zh_TW`) to automatically switch interface language based on your browser's language settings.
- **100% Local & Private**: Uses zero external servers or Google API logins—only Chrome `storage` (`sync` for title presets, `local` for day colors).

## Installation (Chrome)

1. Click the green **`<> Code`** button on GitHub → **`Download ZIP`**.
2. Extract the ZIP archive into a permanent folder (make sure `manifest.json` is directly inside the folder you select).
3. Open `chrome://extensions/` in Chrome.
4. Enable **Developer mode** in the top-right corner.
5. Click **Load unpacked** and select the extracted folder.
6. Refresh your Google Calendar tab (`F5`).

> **Updating**: After pulling or downloading a new version, open `chrome://extensions/` and click the reload button (**↻**) on this extension, then refresh Google Calendar.

## Usage

- **Preset Titles**: Click the title input when creating/editing an event, click an item (or use `↑` `↓` + `Enter`, `Esc` to dismiss). Click the extension toolbar icon → **Title Presets** tab to add, delete, reorder, or reset presets.
- **Day Colors**: Hover any day cell and click the top-right palette dot to choose or clear a color. You can also manage all colored dates from the extension popup's **Day Colors** tab. *(Note: Day-cell colors apply to desktop Chrome only and do not sync to the mobile app.)*

## License

Licensed under the [MIT License](./LICENSE).
