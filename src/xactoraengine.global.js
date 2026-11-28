// Optional classic-script entry point. Native ES modules remain the source of truth.
// Wait for xactoraengineReady before using the constructor or module exports.
globalThis.xactoraengineReady ??= import('./engine.js').then(api => {
    globalThis.xactoraengine = api.xactoraengine;
    return api;
});
