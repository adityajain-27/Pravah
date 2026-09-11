from shapely.ops import unary_union
def merge(geometries):return unary_union(geometries).buffer(0)
