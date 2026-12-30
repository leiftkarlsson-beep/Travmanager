"""Generate the printable TravManager manual from app/manual-content.json."""
import json, sys, re
from pathlib import Path
from xml.sax.saxutils import escape
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.lib.colors import HexColor, white
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import Paragraph
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics
from reportlab.lib.utils import ImageReader
ROOT=Path(__file__).resolve().parents[1]
sections=json.loads((ROOT/'app/manual-content.json').read_text())
output=Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'public/TravManager_Anvandarmanual.pdf'
output.parent.mkdir(parents=True,exist_ok=True)
for name,file in [('Regular','DejaVuSans.ttf'),('Bold','DejaVuSans-Bold.ttf')]:
 pdfmetrics.registerFont(TTFont(name,'/usr/share/fonts/truetype/dejavu/'+file))
W,H=A4; red=HexColor('#c91e30'); black=HexColor('#17191c'); grey=HexColor('#61666e'); line=HexColor('#e1e3e7')
c=canvas.Canvas(str(output),pagesize=A4)
c.setTitle('TravManager – Användarmanual 2.4');c.setAuthor('Bangz');c.setSubject('Användarmanual för stalladministration och ägarportal')
def txt(x,y,text,font='Regular',size=11,color=black):
 c.setFont(font,size);c.setFillColor(color);c.drawString(x,y,text)
def para(text,x,y,width,size=10.4,leading=14,color=black,font='Regular',draw=True):
 sty=ParagraphStyle('p',fontName=font,fontSize=size,leading=leading,textColor=color,spaceAfter=0)
 p=Paragraph(escape(text),sty);_,h=p.wrap(width,1000)
 if draw:p.drawOn(c,x,y-h)
 return y-h
def foot(num):
 c.setStrokeColor(line);c.line(44,40,W-44,40)
 txt(44,24,'TRAVMANAGER  /  BANGZ',font='Bold',size=8.5,color=grey)
 c.setFont('Regular',8.5);c.setFillColor(grey);c.drawRightString(W-44,24,f'Version 2.4  •  {num} / {len(sections)+2}')
def header(num,title,intro):
 c.setFillColor(red);c.rect(0,H-11,W,11,fill=1,stroke=0)
 txt(44,H-44,'TRAVMANAGER  /  ANVÄNDARMANUAL',font='Bold',size=9,color=red)
 y=para(title,44,H-62,W-88,size=23,leading=29,font='Bold')
 y=para(intro,44,y-9,W-88,size=11,leading=15,color=grey)
 c.setStrokeColor(line);c.line(44,y-13,W-44,y-13)
 foot(num)
 return y-24
# cover
c.setFillColor(black);c.rect(0,0,W,H,fill=1,stroke=0)
im=ImageReader(str(ROOT/'public/trav-upplopp.png'));iw,ih=im.getSize();height=W*ih/iw
c.drawImage(im,0,H-height,W,height)
c.setFillColor(red);c.rect(0,H-height-12,W,12,fill=1,stroke=0)
c.setFillColor(red);c.roundRect(44,H-height-96,60,55,7,fill=1,stroke=0)
txt(54,H-height-78,'TM',font='Bold',size=25,color=white)
txt(120,H-height-63,'TravManager',font='Bold',size=28,color=white)
txt(121,H-height-85,'BY BANGZ',font='Bold',size=10,color=HexColor('#f2b1b8'))
y=para('Användarmanual',44,H-height-132,W-88,size=39,leading=46,color=white,font='Bold')
y=para('Stallvardagen, samlad.',44,y-15,W-88,size=18,leading=24,color=HexColor('#f5d4d8'),font='Bold')
y=para('För tränare, stallpersonal, hästägare och administratörer.',44,y-22,W-88,size=13,leading=19,color=white)
c.setStrokeColor(HexColor('#4a4b4d'));c.line(44,120,W-44,120)
txt(44,97,'VERSION 2.4  •  PRIVAT TESTVERSION',font='Bold',size=10.5,color=white)
txt(44,75,'29 december 2026  |  Bangz',size=10,color=HexColor('#dddddd'))
txt(44,52,'travmanager-bangz.genuinebonus9.chatgpt.site',size=9.5,color=HexColor('#dddddd'))
c.linkURL('https://travmanager-bangz.genuinebonus9.chatgpt.site',(44,47,W-44,64),relative=0)
c.showPage()
# contents
y=header(2,'Innehåll','Manualen följer stallvardagens arbetsflöde, från konto till uppföljning.')
for i,s in enumerate(sections):
 y-=2
 txt(44,y-11,f'{i+1:02d}',font='Bold',size=11,color=red)
 txt(76,y-11,s['title'],font='Bold',size=11.2)
 c.setFont('Regular',10.5);c.setFillColor(grey);c.drawRightString(W-44,y-11,str(i+3))
 c.setStrokeColor(line);c.line(44,y-22,W-44,y-22)
 c.linkRect('',f'chapter-{i}',(44,y-22,W-44,y+2),relative=0,thickness=0)
 y-=34
c.showPage()
for i,s in enumerate(sections):
 c.bookmarkPage(f'chapter-{i}');c.addOutlineEntry(s['title'],f'chapter-{i}',0)
 y=header(i+3,s['title'],s['intro'])
 # choose readable font size which keeps a chapter on one page
 width=W-88
 for size in [12.2,11.8,11.4,11,10.7,10.4,10.1,9.8]:
  leading=size*1.35;yy=y
  for b in s['blocks']:
   yy=para(b['heading'],44,yy,width,size=11.7,leading=15,font='Bold',draw=False)-3
   yy=para(b['text'],44,yy,width,size=size,leading=leading,draw=False)-11
  noteheight=0-para(s['note'],0,0,width-24,size=10,leading=13,draw=False)
  if yy-noteheight-29>=48:break
 else:raise RuntimeError('Chapter does not fit '+s['title'])
 for b in s['blocks']:
  y=para(b['heading'],44,y,width,size=11.7,leading=15,color=red,font='Bold')-3
  y=para(b['text'],44,y,width,size=size,leading=leading)-11
 c.setFillColor(HexColor('#f9edef'));c.roundRect(44,y-noteheight-22,width,noteheight+22,7,fill=1,stroke=0)
 c.setFillColor(red);c.rect(44,y-noteheight-22,3,noteheight+22,fill=1,stroke=0)
 para(s['note'],56,y-10,width-24,size=10,leading=13,color=black)
 c.showPage()
c.save()
print(output)
