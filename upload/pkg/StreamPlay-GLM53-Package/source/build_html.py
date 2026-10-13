import base64, json
from pathlib import Path

root=Path(__file__).resolve().parents[1]
def uri(path):
    data=path.read_bytes()
    mime='image/png' if data[:8]==b'\x89PNG\r\n\x1a\n' else 'image/webp' if data[:4]==b'RIFF' else 'image/jpeg'
    return 'data:'+mime+';base64,'+base64.b64encode(data).decode()

# Content configuration: add your own media URL only when the source is ready.
titles=[
 dict(id='cricket',title='IPL / T20 Cricket',short='IPL / T20',type='live',genre='Live sports · Cricket',tag='SPORTS SPOTLIGHT',description='Big rivalries. Every boundary. Explore the cricket match centre and follow the official schedule.',hero='cricket-hero',poster='cricket-hero',portrait=False,source='https://www.iplt20.com/',credit='IPL official gallery',language='Cricket',cta='Explore sports'),
 dict(id='drishyam',title='Drishyam 3',short='Drishyam 3',type='movie',genre='Mystery · Thriller',tag='THRILLER SPOTLIGHT',description='Georgekutty’s story continues. Step back into a world of buried secrets, impossible choices and suspense.',hero='drishyam-hero',poster='drishyam-poster',portrait=True,source='https://d3.avdtickets.com/',credit='Drishyam 3 official campaign',language='Malayalam',cta='Explore movie'),
 dict(id='bridgerton',title='Bridgerton',short='Bridgerton',subtitle='Season 4',type='series',genre='Romance · Period drama',tag='SERIES SPOTLIGHT',description='A masquerade. A mysterious encounter. Benedict and Sophie’s romance takes centre stage in a new social season.',hero='bridgerton-hero',poster='bridgerton-hero',portrait=False,source='https://www.netflix.com/tudum/articles/bridgerton-season-4-cast-release-date-news',credit='Netflix Tudum · Bridgerton Season 4',language='English',cta='Explore series'),
 dict(id='hoppers',title='Hoppers',short='Hoppers',type='kids',genre='Animation · Family adventure',tag='FAMILY SPOTLIGHT',description='Mabel hops into the animal kingdom as a robotic beaver. A small hero discovers a wonderfully wild world.',hero='hoppers-hero',poster='hoppers-poster',portrait=False,source='https://movies.disney.com/hoppers',credit='Disney · Pixar · Hoppers',language='English',cta='Explore movie'),
 dict(id='kohrra',title='Kohrra',short='Kohrra',subtitle='Season 2',type='series',genre='Crime · Mystery drama',tag='CRIME SPOTLIGHT',description='A new case and a new partnership. Garundi and Dhanwant Kaur investigate the secrets hidden beneath Punjab’s silence.',hero='kohrra-poster',poster='kohrra-poster',portrait=True,source='https://about.netflix.com/en/news/a-new-case-darker-secrets-garundi-answers-to-a-different-boss-in-season-2-of-kohrra',credit='Netflix · Kohrra Season 2',language='Punjabi',cta='Explore series'),
 dict(id='hailmary',title='Project Hail Mary',short='Project Hail Mary',type='movie',genre='Science fiction · Space adventure',tag='SCI-FI SPOTLIGHT',description='One astronaut. An impossible mission. Ryland Grace must unravel a cosmic mystery to give Earth a fighting chance.',hero='hailmary-hero' if (root/'assets/hailmary-hero.jpg').exists() else 'hailmary-poster',poster='hailmary-poster',portrait=not (root/'assets/hailmary-hero.jpg').exists(),source='https://www.sonypictures.co.uk/movies/project-hail-mary',credit='Sony Pictures / Dolby · Project Hail Mary',language='English',cta='Explore movie')
]
assets={name:uri(root/('assets/'+name+'.jpg')) for name in {t[key] for t in titles for key in ('hero','poster')}}
assets['logo']=uri(root/'assets/streamplay-logo.png')
for t in titles:
    t.update(streamUrl='',isLive=False,isNew=t['type']!='live')
html=(root/'source/template.html').read_text()
html=html.replace('__CATALOGUE__',json.dumps({'titles':titles,'assets':assets},ensure_ascii=False).replace('</','<\\/'))
(root/'StreamPlay-Final.html').write_text(html)
print('Created StreamPlay-Final.html',round(len(html.encode())/1024/1024,2),'MiB; 6 embedded hero slides')
