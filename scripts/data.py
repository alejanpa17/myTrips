"""Build the compact gazetteer and ETOPO fallback from downloaded source data."""
import csv, json, zipfile, io, pathlib, numpy as np
from PIL import Image
base = pathlib.Path('.cache')
rows = []
def add(name, country, lat, lng, iata, icao, extra):
    rows.append([name,country,round(float(lat),5),round(float(lng),5),iata,icao,extra])
with zipfile.ZipFile(base/'cities.zip') as z:
    cities=sorted(csv.reader(io.TextIOWrapper(z.open('cities15000.txt'),encoding='utf8'),delimiter='\t',quoting=csv.QUOTE_NONE),key=lambda c:-int(c[14]))
    for c in cities:
        aliases=list(dict.fromkeys([c[2]]+c[3].split(',')))
        if c[1] in ('Munich','München') and c[8]=='DE': aliases=['Munich','Múnich','München','Muenchen']+aliases
        add(c[1],c[8],c[4],c[5],'','',','.join(aliases[:24]))
with open(base/'airports.csv',encoding='utf-8-sig') as file:
    for a in csv.DictReader(file):
        if a['type']=='closed' or not (a['iata_code'] or a['icao_code']):continue
        add(a['municipality'] or a['name'],a['iso_country'],a['latitude_deg'],a['longitude_deg'],a['iata_code'],a['icao_code'],a['name'])
print(len(rows))
pathlib.Path('public/places.json').write_text(json.dumps(rows,ensure_ascii=False,separators=(',',':')),encoding='utf8')
import rasterio
with rasterio.open(base/'dem.tif') as dem:
    h=dem.read(1,out_shape=(1440,2880),resampling=rasterio.enums.Resampling.bilinear)
    np.maximum(0,h).astype('<u2').tofile('public/heights.bin')
    sea=dem.read(1,out_shape=(2160,4320),resampling=rasterio.enums.Resampling.bilinear)
    y,x=np.gradient(sea)
    depth=np.clip(1+sea/7200,0,1)
    Image.fromarray(np.clip(depth*225+np.clip((x+y)*.14,-42,42),0,255).astype('uint8')).save('public/depth.jpg',quality=91)
