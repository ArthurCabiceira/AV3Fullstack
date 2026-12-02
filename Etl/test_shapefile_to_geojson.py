import json
import unittest

from shapefile_to_geojson import DEFAULT_OUTPUT, TARGETS, signed_area, to_geometry


class GeometryTests(unittest.TestCase):
    def test_exterior_becomes_counterclockwise_and_hole_clockwise(self):
        exterior_cw = [(0, 0), (0, 10), (10, 10), (10, 0), (0, 0)][:-1]
        hole_ccw = [(2, 2), (8, 2), (8, 8), (2, 8)]
        geometry = to_geometry([exterior_cw, hole_ccw])
        self.assertEqual(geometry["type"], "Polygon")
        outer, hole = geometry["coordinates"]
        self.assertGreater(signed_area([tuple(p) for p in outer]), 0)
        self.assertLess(signed_area([tuple(p) for p in hole]), 0)

    def test_two_exteriors_make_a_multipolygon(self):
        a = [(0, 0), (0, 1), (1, 1), (1, 0)]
        b = [(5, 5), (5, 6), (6, 6), (6, 5)]
        self.assertEqual(to_geometry([a, b])["type"], "MultiPolygon")


@unittest.skipUnless(DEFAULT_OUTPUT.exists(), "bairros.geo.json ainda não foi gerado")
class OutputTests(unittest.TestCase):
    def test_file_has_the_two_target_neighborhoods_inside_salvador(self):
        data = json.loads(DEFAULT_OUTPUT.read_text(encoding="utf-8"))
        self.assertEqual({f["properties"]["CD_BAIRRO"] for f in data["features"]}, set(TARGETS))
        for feature in data["features"]:
            ring = feature["geometry"]["coordinates"][0]
            for lon, lat in ring:
                self.assertTrue(-38.6 < lon < -38.3 and -13.1 < lat < -12.8)
            self.assertGreater(signed_area([tuple(p) for p in ring]), 0)


if __name__ == "__main__":
    unittest.main()
