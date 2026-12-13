// Any accidental network use during archive verification fails immediately.
globalThis.fetch=async()=>{throw Error('Network disabled for offline archive validation');};
