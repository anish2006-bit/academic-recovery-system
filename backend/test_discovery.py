from unittest import TestCase

from . import discovery, graph


def passage(document_id: int, page: int, text: str) -> discovery.Passage:
    return discovery.Passage(
        ref=discovery.Reference(document_id=document_id, kind="notes", page=page),
        text=text,
    )


class DiscoveryTests(TestCase):
    def test_filters_ocr_junk_and_normalizes_case_duplicates(self):
        samples = list(
            discovery.candidates(
                "= — — Voe\nPart A - Objective Type\nFIne structure"
            )
        )
        self.assertNotIn(("= — — Voe", True), samples)
        self.assertFalse(any("Objective Type" in concept for concept, _ in samples))
        self.assertIn(("Fine structure", False), samples)

        found = discovery.discover(
            [
                passage(1, 1, "FIne structure"),
                passage(1, 2, "fine structure"),
            ],
            [],
            10,
            None,
        )
        self.assertIn("Fine structure", [concept.name for concept in found])
        self.assertNotIn("FIne structure", [concept.name for concept in found])

    def test_proposes_ordered_and_cue_edges_as_a_dag(self):
        nodes = [
            graph.Node(name="Foundation"),
            graph.Node(name="Perturbation"),
            graph.Node(name="Fine structure"),
        ]
        passages = [
            passage(1, 1, "Chapter 1: Foundation"),
            passage(1, 2, "Chapter 2: Perturbation"),
            passage(1, 3, "Fine structure requires Perturbation."),
        ]
        suggestions = discovery.propose(nodes, passages)
        edges = {(item.parent, item.child) for item in suggestions}
        self.assertIn(("Foundation", "Perturbation"), edges)
        self.assertIn(("Perturbation", "Fine structure"), edges)
        updated = [
            node.model_copy(
                update={
                    "requires": [
                        *(node.requires),
                        *[item.parent for item in suggestions if item.child == node.name],
                    ]
                }
            )
            for node in nodes
        ]
        graph.analyze(updated, set())

    def test_rejects_an_inferred_cycle(self):
        nodes = [
            graph.Node(name="Foundation", requires=["Perturbation"]),
            graph.Node(name="Perturbation"),
        ]
        suggestions = discovery.propose(
            nodes,
            [
                passage(1, 1, "Chapter 1: Foundation"),
                passage(1, 2, "Chapter 2: Perturbation"),
            ],
        )
        self.assertFalse(suggestions)
