import test from 'node:test';
import assert from 'node:assert/strict';
import {narResults} from '../chihou/nar-result.mjs';
const day='20270101',id='2027-01-01|大井|1',crc=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0)}return (c^0xffffffff)>>>0};
function zip(files){let offset=0;const locals=[],cent=[];for(const [name,text] of Object.entries(files)){const n=Buffer.from(name),b=Buffer.from(text),l=Buffer.alloc(30),c=Buffer.alloc(46);l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc(b),14);l.writeUInt32LE(b.length,18);l.writeUInt32LE(b.length,22);l.writeUInt16LE(n.length,26);locals.push(l,n,b);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt32LE(crc(b),16);c.writeUInt32LE(b.length,20);c.writeUInt32LE(b.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);cent.push(c,n);offset+=l.length+n.length+b.length}const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(cent.length/2,8);end.writeUInt16LE(cent.length/2,10);end.writeUInt32LE(Buffer.concat(cent).length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,...cent,end])}
const row=n=>{const r=Array(36).fill('');Object.assign(r,{0:'大井',1:day,2:1,5:n,6:'架空,馬',31:n});return r.map(x=>'"'+x+'"').join(',')};
const pay=(over={})=>Object.assign(Array(54).fill(''),{0:'大井',1:day,2:1,3:'架空',4:1,5:150,7:1,8:110,10:2,11:120,13:3,14:180,24:1,25:2,26:250,28:1,29:2,30:420,32:1,33:2,34:200,36:1,37:3,38:350,40:2,41:3,42:450,44:1,45:2,46:3,47:1000,49:1,50:2,51:3,52:4000},over).join(',');
const file=(p=pay(),horses=Array.from({length:8},(_,i)=>row(i+1)).join('\r\n'))=>zip({[day+'_horselist.csv']:horses,[day+'_payback.csv']:p});
test('7.1.6 NAR公式レースデータ：競馬場・日付・レース番号・着順・全払戻を照合できる通常決着',()=>{
 const R=narResults(file()).get(id);assert.equal(R.state,'確定');assert.equal(R.k,'1-2-3');assert.equal(R.pay,1000);assert.equal(R.finish.length,8);assert.equal(R.pays.length,10);
});
test('7.1.6 NAR公式レースデータ：別日、別組、払戻欠損、重複、同着、破損ZIPを確定しない',()=>{
 for(const p of [pay({1:'20270102'}),pay({46:4}),pay({47:''}),pay({38:''}),pay()+'\n'+pay()])assert.equal(narResults(file(p)).size,0);
 assert.equal(narResults(file(pay(),Array.from({length:8},(_,i)=>row(i+1)).join('\n')+'\n'+row(1))).size,0);
 const b=file();b[60]^=1;assert.throws(()=>narResults(b));assert.throws(()=>narResults(zip({'../bad.csv':'x',[day+'_payback.csv']:pay()})));
});
