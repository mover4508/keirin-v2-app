// 出走表から、予想に使う項目を読み取る（入力項目①：出走表の項目）。
// 読み取れない項目は null にし、エンジン側では「中立（どちらにも動かさない）」として扱う。
import {norm} from './text.mjs';

const MARKS={'◎':5,'○':4,'▲':3,'△':2,'×':1,'注':1,'☆':1,'★':1};
const CLASS={SS:6,S1:5,S2:4,A1:3,A2:2,A3:1,L1:3};
const ROW=/^([○◎▲△×注☆★])?\s*(?:([1-6])\s+)?([1-9])\s+([^\d\t]+?)\s+(\d{2})\s+(\S+)\s+(\d{1,3})\s+(SS|[SAL][123])\s+(\S+)\s+([1-9]\.\d+)(?:\s+[1-9]\.\d+)?\s+(\d{1,3}\.\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)(?:\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(\d+))?/;

// 直近の着順（「初3」「予2準4特3」など）から、着の数字だけを取り出す。
const placings=s=>[...s.matchAll(/[初予準決特般選一二優][\s]*([1-9])/g)].map(m=>+m[1]);

export function readCard(body){
  const lines=norm(body).replace(/\r/g,'').split('\n');
  const riders=[];let cur=null;
  for(const raw of lines){
    const line=raw.trim();
    const m=line.match(ROW);
    if(m){
      cur={n:+m[3],mark:m[1]?MARKS[m[1]]:0,age:+m[5],pref:m[6],term:+m[7],cls:m[8],clsRank:CLASS[m[8]]??null,
        style:m[9],gear:+m[10],score:+m[11],firsts:+m[12],seconds:+m[13],thirds:+m[14],outs:+m[15],
        win:+m[16],top2:+m[17],top3:+m[18],
        nige:m[19]!=null?+m[19]:null,makuri:m[20]!=null?+m[20]:null,sashi:m[21]!=null?+m[21]:null,marker:m[22]!=null?+m[22]:null,
        S:m[23]!=null?+m[23]:null,B:m[24]!=null?+m[24]:null,recent:[]};
      riders.push(cur);continue;
    }
    if(!cur)continue;
    if(/^周回予想/.test(line)){cur=null;continue}
    if(/^[初予準決特般選一二優][1-9]/.test(line.replace(/\s/g,'')))cur.recent.push(...placings(line.replace(/\s/g,'')));
  }
  const lineText=norm(body).match(/周回予想[^\n]*\n([^\n]+)/)?.[1];
  let groups=null;
  if(lineText){
    const g=lineText.trim().split(/\t{2,}| {2,}/).map(x=>x.trim().split(/\s+/).map(Number)).filter(x=>x.every(n=>n>=1&&n<=9));
    if(g.length&&g.flat().length===riders.length&&new Set(g.flat()).size===riders.length)groups=g;
  }
  for(const r of riders){
    r.form=r.recent.length?r.recent.reduce((a,b)=>a+b,0)/r.recent.length:null;
    const starts=r.firsts+r.seconds+r.thirds+r.outs;
    r.starts=starts;
    if(r.score===0&&starts===0){r.score=null;r.win=r.top2=r.top3=null}
    if(groups){
      const gi=groups.findIndex(g=>g.includes(r.n)),g=groups[gi];
      r.line=gi+1;r.lineSize=g.length;r.linePos=g.length===1?0:g.indexOf(r.n)+1; // 0=単騎 1=先頭 2=番手 3=3番手以降
    }else{r.line=null;r.lineSize=null;r.linePos=null}
  }
  return {riders,groups};
}
