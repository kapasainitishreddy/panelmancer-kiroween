const encoder=new TextEncoder();
const decoder=new TextDecoder();

function asBytes(value){
 if(typeof value==='string')return encoder.encode(value);
 if(value instanceof Uint8Array)return value;
 if(value instanceof ArrayBuffer)return new Uint8Array(value);
 throw new TypeError('BagIt payload content must be text or bytes.');
}
function safePayloadPath(path){
 if(typeof path!=='string'||!path.startsWith('data/')||path.includes('\\')||/[\r\n%]/.test(path)||path.startsWith('/')||path.split('/').some(x=>!x||x==='.'||x==='..'))
  throw new Error('Payload paths must be safe, relative data/ paths.');
 return path;
}
export async function sha256(bytes){
 if(!globalThis.crypto?.subtle)throw new Error('SHA-256 requires Web Crypto. Open Panelmancer on HTTPS or localhost.');
 const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
 return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
function writeText(header,offset,length,value){
 const bytes=encoder.encode(String(value));
 if(bytes.length>length)throw new Error('USTAR field is too long: '+value);
 header.set(bytes,offset);
}
function writeOctal(header,offset,length,value){
 const text=Number(value).toString(8).padStart(length-1,'0')+'\0';
 writeText(header,offset,length,text);
}
function tarHeader(path,size){
 const header=new Uint8Array(512);
 let name=path,prefix='';
 if(encoder.encode(name).length>100){
  let split=-1;
  for(let i=path.lastIndexOf('/');i>0;i=path.lastIndexOf('/',i-1)){
   const candidateName=path.slice(i+1),candidatePrefix=path.slice(0,i);
   if(encoder.encode(candidateName).length<=100&&encoder.encode(candidatePrefix).length<=155){split=i;break;}
  }
  if(split<0)throw new Error('Archive path exceeds the USTAR path limit: '+path);
  name=path.slice(split+1);prefix=path.slice(0,split);
 }
 writeText(header,0,100,name);
 writeOctal(header,100,8,0o644);
 writeOctal(header,108,8,0);
 writeOctal(header,116,8,0);
 writeOctal(header,124,12,size);
 writeOctal(header,136,12,0);
 header.fill(32,148,156);
 header[156]=48;
 writeText(header,257,6,'ustar\0');
 writeText(header,263,2,'00');
 if(prefix)writeText(header,345,155,prefix);
 const checksum=header.reduce((sum,byte)=>sum+byte,0);
 const check=checksum.toString(8).padStart(6,'0')+'\0 ';
 writeText(header,148,8,check);
 return header;
}
function makeTar(files){
 const chunks=[];
 for(const file of files){
  const data=asBytes(file.bytes);
  chunks.push(tarHeader(file.path,data.length),data);
  const remainder=data.length%512;
  if(remainder)chunks.push(new Uint8Array(512-remainder));
 }
 chunks.push(new Uint8Array(1024));
 const total=chunks.reduce((sum,x)=>sum+x.length,0),result=new Uint8Array(total);
 let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.length;}
 return result;
}
function textFile(path,content){return {path,bytes:encoder.encode(content)};}

/** Build a BagIt 1.0 archive with SHA-256 payload and tag manifests. */
export async function createBagIt({payload,baggingDate=new Date().toISOString().slice(0,10),identifier='panelmancer-preservation-export',sourceOrganization='Syrava / Panelmancer'}={}){
 if(!Array.isArray(payload)||!payload.length)throw new Error('A preservation bag needs at least one payload file.');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(baggingDate))throw new Error('Bagging date must be YYYY-MM-DD.');
 const seen=new Set();
 const payloadFiles=payload.map(file=>{
  const path=safePayloadPath(file.path);
  if(seen.has(path))throw new Error('Duplicate BagIt payload path: '+path);
  seen.add(path);
  return {path,bytes:asBytes(file.content)};
 });
 const payloadBytes=payloadFiles.reduce((sum,file)=>sum+file.bytes.length,0);
 const bagit='BagIt-Version: 1.0\nTag-File-Character-Encoding: UTF-8\n';
 const bagInfo=[
  'Bagging-Date: '+baggingDate,
  'External-Identifier: '+String(identifier).replace(/[\r\n]/g,' ').slice(0,200),
  'Source-Organization: '+String(sourceOrganization).replace(/[\r\n]/g,' ').slice(0,200),
  'Bagging-Software: Panelmancer preservation export',
  'Payload-Oxum: '+payloadBytes+'.'+payloadFiles.length,
  ''
 ].join('\n');
 const manifestRows=[];
 for(const file of payloadFiles)manifestRows.push(await sha256(file.bytes)+'  '+file.path);
 const manifest=manifestRows.join('\n')+'\n';
 const tagFiles=[
  textFile('bagit.txt',bagit),
  textFile('bag-info.txt',bagInfo),
  textFile('manifest-sha256.txt',manifest)
 ];
 const tagManifestRows=[];
 for(const file of tagFiles)tagManifestRows.push(await sha256(file.bytes)+'  '+file.path);
 const tagManifest=tagManifestRows.join('\n')+'\n';
 const files=[...payloadFiles,...tagFiles,textFile('tagmanifest-sha256.txt',tagManifest)];
 return {
  archive:makeTar(files),
  files,
  payloadBytes,
  payloadFiles:payloadFiles.length,
  manifest,
  tagManifest,
  bagInfo
 };
}

function readTarString(bytes,offset,length){
 const field=bytes.subarray(offset,offset+length),end=field.indexOf(0);
 return decoder.decode(end<0?field:field.subarray(0,end));
}
export function parseTar(archive){
 const bytes=asBytes(archive);
 if(bytes.length<1536||bytes.length%512!==0)throw new Error('Invalid USTAR archive length.');
 const files=[];let offset=0,ended=false;
 while(offset+512<=bytes.length){
  const header=bytes.subarray(offset,offset+512);
  if(header.every(byte=>byte===0)){ended=true;break;}
  const expected=parseInt(readTarString(header,148,8).trim(),8),copy=header.slice();
  copy.fill(32,148,156);
  const actual=copy.reduce((sum,byte)=>sum+byte,0);
  if(!Number.isFinite(expected)||actual!==expected)throw new Error('USTAR header checksum mismatch.');
  if(readTarString(header,257,6)!=='ustar')throw new Error('Archive is not USTAR.');
  const name=readTarString(header,0,100),prefix=readTarString(header,345,155),path=prefix?prefix+'/'+name:name;
  const size=parseInt(readTarString(header,124,12).trim(),8),type=header[156];
  if(!path||!Number.isSafeInteger(size)||size<0)throw new Error('Invalid USTAR entry.');
  if(type!==0&&type!==48)throw new Error('Unsupported USTAR entry type.');
  const start=offset+512,end=start+size,padded=start+Math.ceil(size/512)*512;
  if(end>bytes.length||padded>bytes.length)throw new Error('Truncated USTAR payload.');
  files.push({path,bytes:bytes.slice(start,end)});
  offset=padded;
 }
 if(!ended)throw new Error('USTAR end marker is missing.');
 if(bytes.subarray(offset).some(byte=>byte!==0))throw new Error('Unexpected data after USTAR end marker.');
 return files;
}

/** Parse a USTAR archive and verify its BagIt payload and tag manifests. */
export async function verifyBagItArchive(archive){
 try{return await verifyBagIt(parseTar(archive));}
 catch(error){return {valid:false,errors:[error.message],payloadBytes:0,payloadFiles:0};}
}

/** Verify BagIt payload and tag manifests before a bag is trusted or re-used. */
export async function verifyBagIt(files){
 const errors=[],byPath=new Map();
 for(const file of files||[]){
  if(!file||typeof file.path!=='string'||byPath.has(file.path)||file.path.startsWith('/')||file.path.includes('\\')||file.path.split('/').some(part=>!part||part==='.'||part==='..')){errors.push('Duplicate, unsafe or invalid archive path.');continue;}
  byPath.set(file.path,asBytes(file.bytes??file.content));
 }
 const read=path=>byPath.has(path)?decoder.decode(byPath.get(path)):null;
 const bagit=read('bagit.txt'),info=read('bag-info.txt'),manifest=read('manifest-sha256.txt'),tagManifest=read('tagmanifest-sha256.txt');
 if(bagit!=='BagIt-Version: 1.0\nTag-File-Character-Encoding: UTF-8\n')errors.push('Missing or unsupported bagit.txt.');
 if(!info)errors.push('Missing bag-info.txt.');
 if(!manifest)errors.push('Missing manifest-sha256.txt.');
 if(!tagManifest)errors.push('Missing tagmanifest-sha256.txt.');
 const allowedTagFiles=new Set(['bagit.txt','bag-info.txt','manifest-sha256.txt','tagmanifest-sha256.txt']);
 for(const path of byPath.keys())if(!path.startsWith('data/')&&!allowedTagFiles.has(path))errors.push('Unexpected tag file '+path+'.');
 const payloadFiles=[...byPath.keys()].filter(path=>path.startsWith('data/'));
 const payloadBytes=payloadFiles.reduce((sum,path)=>sum+byPath.get(path).length,0);
 const oxum=/^Payload-Oxum:\s*(\d+)\.(\d+)$/m.exec(info||'');
 if(!oxum||Number(oxum[1])!==payloadBytes||Number(oxum[2])!==payloadFiles.length)errors.push('Payload-Oxum does not match payload bytes and file count.');
 const checkManifest=async(content,label,expectedPaths)=>{
  if(!content)return;
  const rows=content.split(/\r?\n/).filter(Boolean),found=new Set();
  for(const row of rows){
   const match=/^([a-f0-9]{64})  (.+)$/.exec(row);
   if(!match){errors.push(label+' contains a malformed row.');continue;}
   const [,expected,path]=match;
   if(found.has(path)){errors.push(label+' repeats '+path+'.');continue;}
   found.add(path);
   const bytes=byPath.get(path);
   if(!bytes){errors.push(label+' references missing file '+path+'.');continue;}
   if(await sha256(bytes)!==expected)errors.push(label+' hash mismatch for '+path+'.');
  }
  for(const path of expectedPaths)if(!found.has(path))errors.push(label+' omits '+path+'.');
  for(const path of found)if(!expectedPaths.includes(path))errors.push(label+' references unexpected file '+path+'.');
 };
 await checkManifest(manifest,'Payload manifest',payloadFiles);
 await checkManifest(tagManifest,'Tag manifest',['bagit.txt','bag-info.txt','manifest-sha256.txt']);
 return {valid:errors.length===0,errors,payloadBytes,payloadFiles:payloadFiles.length};
}
