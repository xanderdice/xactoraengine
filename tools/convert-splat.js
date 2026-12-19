import {readFile,stat,open,unlink} from 'node:fs/promises';
import {decodeGaussianPLY,encodeGaussianStream} from '../src/assets/gaussian-splat.js';
import {ASSET_LIMIT} from '../src/assets/asset-input.js';
const [source,target]=process.argv.slice(2);
if(!source||!target||!/\.ply$/i.test(source)||!/\.xgs$/i.test(target))throw Error('Usage: node tools/convert-splat.js source.ply target.xgs');
const info=await stat(source);if(!info.isFile()||info.size>ASSET_LIMIT)throw Error('PLY input exceeds file limit');
const asset=await decodeGaussianPLY(await readFile(source),{maxBytes:1024*1048576});const blob=encodeGaussianStream(asset);if(blob.size>ASSET_LIMIT)throw Error('XGS output exceeds file limit');
const file=await open(target,'wx');try{try{for await(const chunk of blob.stream())await file.writeFile(chunk);}finally{await file.close();}}catch(error){await unlink(target);throw error;}
console.log(JSON.stringify({sourceBytes:info.size,compressedBytes:blob.size,count:asset.count,pages:asset.pages.length,ratio:blob.size/info.size}));
