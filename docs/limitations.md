# Known Limitations

- Prices and transport costs are illustrative fixtures prepared for the prototype. They are not current or official records.
- The calculation deducts one sample transport cost for the complete lot. It does not estimate distance or vehicle cost.
- The recommendation compares two estimated net amounts. It does not account for grade, arrivals, buyer reliability, fees, loading, unloading, wastage, storage, or price changes at sale time.
- Speech recognition depends on browser support. Safari and Firefox may not expose the required API. Recognition can depend on network access even though the application and calculation run locally.
- The STT selector exposes all 22 scheduled Indian languages plus Indian English, but actual recognition support and quality depend on the browser and operating system. Automatic detection uses the transcript's writing system and language markers; languages sharing the same script may require manual selection.
- Recognition quality has not been validated with field recordings, dialects, background noise, or a representative speaker set.
- The parser recognizes a small set of crop names, mandi names, units, and number words. Manual correction is the supported recovery path.
- Browser speech synthesis depends on installed system voices. The displayed result remains authoritative when speech is missing or unclear.
- The optional Cartesia adapter requires a key. It loads India-native voices dynamically, uses locale-aware defaults, and falls back to browser speech when the provider or catalog is unavailable.
- The prototype has no farmer account, memory, alerts, WhatsApp, IVR, missed-call callback, live mandi feed, weather advice, crop diagnosis, schemes, human callback, or FPO selling workflow.
- This is a demonstration decision aid. A farmer should confirm current prices and actual charges before deciding where to sell.
