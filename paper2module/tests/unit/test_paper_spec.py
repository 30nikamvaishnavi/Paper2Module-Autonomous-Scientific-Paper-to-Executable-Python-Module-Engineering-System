import ast
import pathlib
import unittest


class TestPaper2ModulePythonRepo(unittest.TestCase):
    def test_all_python_files_parse_cleanly(self):
        repo_root = pathlib.Path(__file__).resolve().parents[2]
        py_files = list(repo_root.rglob("*.py"))
        self.assertGreaterEqual(len(py_files), 6)
        for path in py_files:
            source = path.read_text(encoding="utf-8")
            ast.parse(source, filename=str(path))


if __name__ == "__main__":
    unittest.main()
