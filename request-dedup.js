'use strict';
const WINDOW=4*60*60*1000;
const normalize=value=>typeof value==='string'?value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/\s+/g,' '):'';
function songKey(song,artist){
 const a=normalize(song),b=normalize(artist);
 return a&&b?JSON.stringify([a,b]):'';
}
function matchesActiveSong(requests,djId,input,now=Date.now()){
 const key=songKey(input.song,input.artist);
 if(!key)return [];
 return requests.filter(r=>r.djId===djId&&r.kind!=='birthday'&&['pending','accepted'].includes(r.status)&&now-r.created<WINDOW&&r.created<=now&&(!input.venueSet||!r.venueSet||r.venueSet===input.venueSet)&&songKey(r.song,r.artist)===key);
}
module.exports={songKey,matchesActiveSong};
