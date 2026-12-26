wasmtime::component::bindgen!({
    world: "runner",
    path: "wit",
    imports: { default: async },
});
