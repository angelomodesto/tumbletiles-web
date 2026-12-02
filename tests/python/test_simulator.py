# Cross-language integration tests. Feed seeded boards and commands to
# scripts/python-test-driver.mjs, compare its model snapshots to an independent Python
# implementation, and inspect XML exports and preset metadata.

"""Independent oracle checks against the actual TypeScript engine, using stdlib only.

This checks internal model consistency, not equivalence to the desktop simulator
or validation of published experiments. Seeded cases are reproducible.
"""
import copy
import json
import os
from pathlib import Path
import random
import subprocess
import unittest
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parents[2] # Resolve fixture and bridge paths from the repository root.
DELTAS = {'N': (0, -1), 'S': (0, 1), 'E': (1, 0), 'W': (-1, 0)} # Represent each compass command as one horizontal or vertical cell.


# ============================================================
# SECTION: PYTHON BOARD NORMALIZATION
# Purpose: Return sorted tile triples within sorted groups so assembly IDs and iteration order do
# not affect comparison.
# ============================================================

def normalized(groups):
    return sorted(sorted((t['x'], t['y'], t.get('typeId', '')) for t in group) for group in groups)


# ============================================================
# SECTION: INDEPENDENT MOVEMENT AND BONDING ORACLE
# Purpose: Compute the maximal synchronous movable set, apply complete tilts, and join same-type
# side contacts with a union-find.
# ============================================================

def oracle(config, commands):
    """Find the greatest simultaneously movable set by pruning blocked groups.

    Bonds are graph connected components of adjacent permitted contacts.
    Only adjacent robots with the same nonempty type bond, regardless of glues or imported rules.
    The oracle does not import or translate TypeScript source.
    """
    groups = [[copy.deepcopy(t)] for t in config['tiles'] if not t['isConcrete']] # Start with independent robot records in singleton groups.
    walls = {(t['x'], t['y']) for t in config['tiles'] if t['isConcrete']} # Index fixed obstacles by their coordinate pair.

    # Build components of currently touching same-type groups by linking their representatives.
    def bond():
        nonlocal groups
        parent = list(range(len(groups))) # Start union-find with each group as its own representative.

        # Follow parent links to the representative of the group containing index i.
        def find(i):
            while parent[i] != i: # Follow links until this group reaches its representative.
                i = parent[i]
            return i

        # Return whether two tile dictionaries share a side and the same defined type.
        def compatible(a, b):
            dx, dy = b['x'] - a['x'], b['y'] - a['y'] # Measure the offset from the first tile to the second.
            faces = {(0, -1): (0, 2), (1, 0): (1, 3), (0, 1): (2, 0), (-1, 0): (3, 1)}
            if (dx, dy) not in faces: # Reject diagonal or distant contacts.
                return False
            return a.get('typeId') is not None and a['typeId'] == b.get('typeId')

        for i, left in enumerate(groups):
            for j in range(i):
                if any(compatible(a, b) for a in left for b in groups[j]):
                    parent[find(i)] = find(j) # Unite the connected group representatives.
        components = {}
        for i, group in enumerate(groups):
            components.setdefault(find(i), []).extend(group) # Gather pieces under the representative of their bonded component.
        groups = list(components.values())

    bond()
    snapshots = [normalized(groups)] # Record normalized groups before issuing any command.
    for command in commands:
        dx, dy = DELTAS[command]
        for _ in range(config['cols'] + config['rows']):
            occupied = {(t['x'], t['y']): i for i, g in enumerate(groups) for t in g} # Read the current robot positions before moving any group.
            movable = set(range(len(groups))) # Start by assuming all robot groups can advance.
            # Repeatedly remove candidates whose destination is outside, is a wall, or belongs to a
            # group already eliminated.
            while True:
                remove = set()
                for i in movable:
                    for tile in groups[i]:
                        dest = tile['x'] + dx, tile['y'] + dy # Add one direction offset to the current tile coordinates.
                        if (not (0 <= dest[0] < config['cols'] and 0 <= dest[1] < config['rows'])
                                or dest in walls or (dest in occupied and occupied[dest] not in movable)):
                            remove.add(i) # Eliminate the entire group when one tile is blocked.
                if not remove:
                    break
                movable -= remove # Propagate blocked status to groups depending on these cells.
            if not movable: # End the full tilt when no group can take another step.
                break
            for i in movable:
                for tile in groups[i]:
                    tile['x'] += dx # Move a surviving candidate one column offset.
                    tile['y'] += dy # Move a surviving candidate one row offset.
        else:
            raise AssertionError('A tumble did not terminate within the board extent')
        bond()
        snapshots.append(normalized(groups))
    return snapshots


# ============================================================
# SECTION: SEEDED TEST SCENARIOS
# Purpose: Create 100 boards with unique occupied coordinates, optional types, varied glue metadata
# and 12 commands per board.
# ============================================================

def scenarios():
    rng = random.Random(20261028) # Seed the random board generator for repeatable failures.
    result = []
    for _ in range(100):
        cols, rows = rng.randint(3, 12), rng.randint(3, 12)
        cells = rng.sample([(x, y) for x in range(cols) for y in range(rows)], rng.randint(2, cols * rows // 2))
        tiles = []
        for x, y in cells:
            wall = rng.random() < .25
            tile = {'x': x, 'y': y, 'isConcrete': wall,
                    'glues': ['', '', '', ''] if wall else [rng.choice(['', 'A', 'zero', 'strong&glue']) for _ in range(4)]}
            type_id = rng.choice(['a', 'b', 'c', None])
            if not wall and type_id is not None:
                tile['typeId'] = type_id
            tiles.append(tile)
        rules = [[a, b] for i, a in enumerate('abc') for b in 'abc'[i:] if rng.random() < .4]
        result.append({'config': {'cols': cols, 'rows': rows, 'tiles': tiles, 'glueFunction': {'zero': 0, 'strong&glue': 3, 'A': 1},
                                 'robotTypes': [{'id': t, 'label': t + ' & <robot>', 'color': '#224466'} for t in 'abc'],
                                 'stickingRules': rules}, 'commands': [rng.choice(list(DELTAS)) for _ in range(12)]})
    return result


# ============================================================
# SECTION: ENGINE AND XML INTEGRATION TESTS
# Purpose: Run the Node bridge once for the test class; compare full-tilt trajectories and
# independently parse the export.
# ============================================================

class EngineReferenceTests(unittest.TestCase):
    @classmethod

    # Send the fixture batch to the driver and decode its response for both tests.
    def setUpClass(cls):
        cls.scenarios = scenarios()
        completed = subprocess.run([os.environ.get('NODE', 'node'), 'scripts/python-test-driver.mjs'],
                                   cwd=ROOT, input=json.dumps(cls.scenarios), text=True, capture_output=True, check=True)
        cls.actual = json.loads(completed.stdout)

    # Arrange seeded boards and compare every returned board's initial and post-command groups with
    # oracle, including rejection of invalid moves through the predicted positions.
    def test_100_boards_and_1200_commands_against_independent_oracle(self):
        for index, (scenario, actual) in enumerate(zip(self.scenarios, self.actual)):
            with self.subTest(board=index):
                expected = oracle(scenario['config'], scenario['commands'])
                snapshots = [sorted(sorted(tuple(tile) for tile in group) for group in frame) for frame in actual['snapshots']] # Record normalized groups before issuing any command.
                self.assertEqual(snapshots, expected) # Compare all initial and post-command robot groups.

    # Parse each driver's XML and assert preserved type labels, glue metadata, same-type rule pairs,
    # and complete unique coordinates.
    def test_exports_are_valid_xml_and_preserve_rules_labels_and_strengths(self):
        for scenario, actual in zip(self.scenarios, self.actual):
            doc = ET.fromstring(actual['xml'])
            strengths = {f.find('Labels').attrib['L1']: float(f.findtext('Strength')) for f in doc.findall('./GlueFunction/Function')}
            self.assertEqual(strengths, scenario['config']['glueFunction']) # Require every named strength, including explicit zero, to survive export.
            rules = [[r.attrib['a'], r.attrib['b']] for r in doc.findall('./StickingRules/Sticking')]
            self.assertEqual(rules, [[t['id'], t['id']] for t in scenario['config']['robotTypes']]) # Check that export uses the editor’s same-type pairs.
            self.assertEqual([t.attrib['label'] for t in doc.findall('./RobotTypes/RobotType')],
                             [t['label'] for t in scenario['config']['robotTypes']])
            self.assertEqual(sorted(tuple(t.findtext(tag) for tag in ['NorthGlue', 'EastGlue', 'SouthGlue', 'WestGlue'])
                                    for t in doc.findall('./TileData/Tile') if t.findtext('Concrete') != 'True'),
                             sorted(tuple(label or '0' for label in t['glues']) for t in scenario['config']['tiles'] if not t['isConcrete']))
            locations = [(t.find('Location').attrib['x'], t.find('Location').attrib['y']) for t in doc.findall('./TileData/Tile')]
            self.assertEqual(len(locations), len(set(locations))) # Reject duplicate tile coordinates in the emitted XML.
            self.assertEqual(len(locations), len(scenario['config']['tiles']))


# ============================================================
# SECTION: PRESET METADATA CHECKS
# Purpose: Parse each bundled XML directly to check the gallery manifest.
# ============================================================

class PresetTests(unittest.TestCase):
    # Use the manifest as input and compare each XML file's dimensions, piece counts and file length
    # to the published metadata.
    def test_gallery_metadata_matches_every_vendored_configuration(self):
        index = json.loads((ROOT / 'public/presets/index.json').read_text())
        for preset in index['presets']:
            with self.subTest(preset=preset['id']):
                source = ROOT / 'public/presets' / preset['file']
                doc = ET.parse(source)
                size = doc.find('BoardSize')
                self.assertEqual((int(size.attrib['width']), int(size.attrib['height'])), (preset['cols'], preset['rows']))
                tiles = doc.findall('./TileData/Tile')
                walls = sum(t.findtext('Concrete') == 'True' for t in tiles) # Index fixed obstacles by their coordinate pair.
                self.assertEqual((len(tiles) - walls, walls), (preset['robots'], preset['walls']))
                self.assertEqual(source.stat().st_size, preset['bytes']) # Check that each manifest byte count matches the fixture on disk.


if __name__ == '__main__':
    unittest.main()
