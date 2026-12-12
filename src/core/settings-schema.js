// Shared authoring descriptors. No renderer, scene or project dependencies.
export const number=(value,min,max)=>({value,min,max});
export const integer=(value,min,max)=>({...number(value,min,max),integer:true});
export const choice=(value,options)=>({value,options});
export const vector=(value,min=-1e6,max=1e6)=>({value,min,max});
export const color=value=>({...vector(value,0,64),color:true});
export const manual=(descriptor,when)=>({...descriptor,when});
export function freezeSchema(node){for(const value of Object.values(node))if(value&&typeof value==='object')freezeSchema(value);return Object.freeze(node);}
export function fieldValid(d,value){
    const validNumber=n=>typeof n==='number'&&Number.isFinite(n)&&(!d.integer||Number.isInteger(n))&&n>=d.min&&n<=d.max;
    return d.options?d.options.includes(value):Array.isArray(d.value)?Array.isArray(value)&&value.length===d.value.length&&value.every(validNumber):typeof d.value==='number'?validNumber(value):typeof value===typeof d.value;
}
