export const buf = (buffer, size) => size ? { buffer, size } : { buffer };
export const makeGroup = (device, pipeline, group, entries) => device.createBindGroup({ layout: pipeline.getBindGroupLayout(group), entries: entries.map((resource, binding) => ({ binding, resource })) });
