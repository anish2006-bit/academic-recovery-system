from unittest import TestCase

from . import cross, pyq
from .db import Document


def document(document_id: int, kind: str, text: str) -> Document:
    return Document(
        id=document_id,
        source=f"{kind}-{document_id}.pdf",
        kind=kind,
        year=2024,
        digest=str(document_id),
        pages=[text],
        chunks=[],
    )


class CrossLinkTests(TestCase):
    def test_generic_terms_alone_do_not_create_links(self):
        question = "Q1. Explain the eigenvalue and Hamiltonian form of this system in detail."
        assignment = document(1, "assignment", question)
        exam = document(2, "exam", question)
        history = pyq.analyze([exam], [])
        self.assertIsNone(
            cross.link_overlap(
                "eigenvalue hamiltonian form system",
                "eigenvalue hamiltonian form system",
            )
        )
        self.assertEqual(cross.links([assignment, exam], history, [], None), [])

    def test_specific_physics_concepts_support_links(self):
        assignment = document(
            1,
            "assignment",
            "Q1. Explain perturbation effects on hydrogen energy levels using the Bohr model.",
        )
        exam = document(
            2,
            "exam",
            "Q1. Explain perturbation effects on hydrogen energy levels using the Bohr model.",
        )
        history = pyq.analyze([exam], [])
        matches = cross.links([assignment, exam], history, [], None)
        self.assertEqual(len(matches), 1)
        self.assertTrue({"perturbation", "hydrogen"} & set(matches[0].shared))
