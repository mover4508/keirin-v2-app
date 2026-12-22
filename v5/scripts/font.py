# 書体（LINE Seed JP、OFL）を、アプリに入れる1つのファイルにまとめる。JIS第1水準の漢字・かな・英数字・記号だけに絞る
import glob,sys,os,io
from fontTools.ttLib import TTFont
from fontTools.merge import Merger,Options as MO
from fontTools.subset import Subsetter,Options
w=sys.argv[1];out=sys.argv[2];mode=sys.argv[3] if len(sys.argv)>3 else 'jis1'
files=sorted(glob.glob(f'package/files/line-seed-jp-*-{w}-normal.woff2'))
# 使う文字
chars=set(chr(c) for c in range(0x20,0x7f))|set('　、。，．・：；？！゛゜´｀¨＾￣＿ヽヾゝゞ〃仝々〆〇ー―‐／＼～∥｜…‥‘’“”（）〔〕［］｛｝〈〉《》「」『』【】＋－±×÷＝≠＜＞≦≧∞∴♂♀°′″℃￥＄￠￡％＃＆＊＠§☆★○●◎◇◆□■△▲▽▼※〒→←↑↓〓−–—①②③④⑤⑥⑦⑧⑨⑩▶◀▸◂✓')
chars|=set(chr(c) for c in list(range(0x3041,0x3097))+list(range(0x30a1,0x30fb))+list(range(0xff01,0xff5f)))
if mode=='jis1':
    for ku in range(16,48):
        for ten in range(1,95):
            try:chars.add(bytes([0xa0+ku,0xa0+ten]).decode('euc_jp'))
            except Exception:pass
    chars|=set('髙﨑濵德塚渚榊凛凜渕邊邉齋齊嶋嵜舘眞惠實澤濱國廣櫻瀧瀨龍曾祐禎穣彌榮壽')
else:chars|=set(open(sys.argv[4],encoding='utf8').read())
tmp=[]
os.makedirs('tmp',exist_ok=True)
for f in files:
    t=TTFont(f);cm=t.getBestCmap() or {};keep=[c for c in cm if chr(c) in chars]
    if not keep:continue
    for tag in ['GSUB','GPOS','GDEF','BASE','vhea','vmtx','VORG','DSIG','kern']:
        if tag in t:del t[tag]
    o=Options();o.layout_features=[];o.notdef_outline=True;o.glyph_names=False;o.hinting=False;s=Subsetter(o);s.populate(unicodes=keep);s.subset(t);t.flavor=None
    p=f'tmp/{len(tmp)}.ttf';t.save(p);tmp.append(p)
mo=MO();m=Merger(options=mo).merge(tmp)
m.flavor='woff2';m.save(out)
t=TTFont(out);cm=t.getBestCmap();miss=[c for c in chars if ord(c) not in cm]
print(out,os.path.getsize(out),'文字数',len(cm),'足りない',len(miss),''.join(miss)[:80])
for p in tmp:os.unlink(p)
