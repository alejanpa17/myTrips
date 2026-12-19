from pmtiles.writer import write
from pmtiles.tile import Compression, TileType
with write('public/world.pmtiles') as w:
    w.write_tile(0,open('.cache/world.pbf','rb').read())
    w.finalize(dict(tile_type=TileType.MVT,tile_compression=Compression.GZIP),{'name':'Natural Earth 50m'})
