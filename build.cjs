// A dependency-free static publisher. The distribution files are only available at build time.
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const target=path.join(__dirname,'public');
function write(name,body) {
  const file=path.join(target,name);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,body,{flag:'wx'});
}
function publish() {
  const configured=process.env.STATIC_RELEASE_KEY;
  if(!configured) {
    const status='<!doctype html><html lang="en"><meta charset="utf-8"><meta name="robots" content="noindex,nofollow,noarchive"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Design preview</title><main><h1>Design preview</h1><p>This preview link is unavailable. Please check the address.</p></main></html>\n';
    write('index.html',status);
    write('404.html',status);
    console.log('Published neutral entry and error documents only.');
    return;
  }
  const key=Buffer.from(configured,'base64');
  if(key.length!==32) throw Error('Unusable configuration.');
  const packed=Buffer.concat(['part-01.bin','part-02.bin','part-03.bin'].map(f=>fs.readFileSync(path.join(__dirname,f))));
  const decipher=crypto.createDecipheriv('aes-256-gcm',key,packed.subarray(0,12));
  decipher.setAAD(Buffer.from('static-release/v1'));
  decipher.setAuthTag(packed.subarray(-16));
  const encoded=Buffer.concat([decipher.update(packed.subarray(12,-16)),decipher.final()]);
  const files=JSON.parse(gunzipSync(encoded,{maxOutputLength:4*1024*1024}).toString('utf8'));
  if(!Array.isArray(files)||!files.length) throw Error('Release format error.');
  const seen=new Set();
  for (const {name,sha256,html} of files) {
    if(!/^(?:(?:[a-z0-9]{6,48}\/)?index|404)\.html$/.test(name)||seen.has(name)) throw Error('File name error.');
    if(crypto.createHash('sha256').update(html).digest('hex')!==sha256) throw Error('Content mismatch.');
    if(!html.includes('noindex,nofollow')||!html.includes('no-referrer')) throw Error('Metadata missing.');
    seen.add(name);
  }
  if(!seen.has('index.html')||!seen.has('404.html')||seen.size<3) throw Error('Incomplete release.');
  for(const {name,html} of files) write(name,html);
  console.log('Verified and published %d static documents.',seen.size);
}
try{publish();}catch{console.error('Could not verify the static release. Check the package and build configuration.');process.exitCode=1;}
