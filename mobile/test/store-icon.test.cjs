'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('store app icon uses a full-size opaque 1024 pixel RGB PNG',()=>{
 const icon=fs.readFileSync(path.join(__dirname,'../assets/icon.png'));
 assert.equal(icon.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(icon.subarray(12,16).toString(),'IHDR');
 assert.equal(icon.readUInt32BE(16),1024);assert.equal(icon.readUInt32BE(20),1024);
 assert.equal(icon[24],8);assert.equal(icon[25],2);
 for(let i=8;i+12<=icon.length;){
  const n=icon.readUInt32BE(i),type=icon.subarray(i+4,i+8).toString();
  assert.notEqual(type,'tRNS','App Store icon cannot contain transparency');
  assert.ok(i+n+12<=icon.length,'Malformed PNG');
  i+=n+12;
  if(type==='IEND')break;
 }
 assert.equal(require('../app.config.js')().icon,'./assets/icon.png');
});
