# Third-party software

Every package openFerment's service and browser app run on: each Python distribution
`core/uv.lock` installs, its extras included, and every JavaScript production
dependency, with its version, the licence its own metadata states, and the part of
openFerment that uses it. The JavaScript build and test tools (`devDependencies`) are
left out. `pnpm check:licences` (`scripts/check-licences.py`) writes
this file from what is installed and fails while the committed copy is stale. The
accepted licence strings, and every package a person accepted, are in
`core/licences.toml`.

## The service and its tests (`core/`)

| Package | Version | Licence | Used by | Passes as |
|---|---|---|---|---|
| alembic | 1.20.1 | MIT | service | allowed |
| annotated-doc | 0.0.5 | MIT | service, through fastapi | allowed |
| annotated-types | 0.8.0 | MIT | service, through anthropic, fastapi, pydantic | allowed |
| ansicolors | 1.1.8 | ISC | the simulation workers, through biorefineries, biosteam | allowed |
| anthropic | 1.0.0 | MIT | service | allowed |
| anyio | 4.14.2 | MIT | service, through anthropic, fastapi, httpx, uvicorn | allowed |
| appdirs | 1.4.4 | MIT | the simulation workers, through cobra | allowed |
| asttokens | 3.0.2 | Apache 2.0 | the simulation workers, through biorefineries, biosteam | allowed |
| asyncpg | 0.32.0 | Apache-2.0 | service | allowed |
| attrs | 26.1.0 | MIT | extra agent, through mcp; extra lit, through sci-rag-kit; the simulation workers, through jsonschema | allowed |
| biopython | 1.88 | LicenseRef-Biopython-License-Agreement | service | allowed |
| biorefineries | 2.35.1 | MIT | the simulation workers | allowed |
| biosteam | 2.54.0 | MIT | the simulation workers | allowed |
| certifi | 2026.7.22 | MPL-2.0 | service, through httpx | accepted by Sean Creighton on 2026-10-14 |
| cffi | 2.1.1 | MIT-0 | extra agent, through mcp; extra lit, through sci-rag-kit | allowed |
| chaospy | 4.3.21 | MIT license | the simulation workers, through biorefineries, biosteam | allowed |
| charset-normalizer | 3.5.2 | MIT | extra lit, through fastembed, sci-rag-kit | allowed |
| chemicals | 1.5.2 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| click | 8.4.2 | BSD-3-Clause | service, through uvicorn | allowed |
| cloudpickle | 3.1.2 | BSD-3-Clause | the simulation workers, through biorefineries | allowed |
| cobra | 0.32.1 | LGPL-2.0-or-later OR GPL-2.0-or-later | the simulation workers | accepted by Sean Creighton on 2026-10-15 |
| colorama | 0.4.6 | License :: OSI Approved :: BSD License | service, through uvicorn | allowed |
| colorpalette | 0.3.3 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| contourpy | 1.4.0 | BSD-3-Clause | the simulation workers, through biorefineries, biosteam | allowed |
| CoolProp | 8.0.0 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| cryptography | 50.0.2 | Apache-2.0 OR BSD-3-Clause | extra agent, through mcp; extra lit, through sci-rag-kit | allowed |
| cycler | 0.12.1 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam | allowed |
| depinfo | 2.2.0 | Apache-2.0 | the simulation workers, through cobra | allowed |
| dill | 0.4.1 | BSD-3-Clause | the simulation workers, through biorefineries | allowed |
| distro | 1.9.0 | License :: OSI Approved :: Apache Software License | extra lit, through sci-rag-kit | allowed |
| docstring_parser | 0.18.0 | MIT | service, through anthropic | allowed |
| et_xmlfile | 2.0.0 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| executing | 2.3.0 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| fastapi | 0.141.1 | MIT | service | allowed |
| fastembed | 0.9.0 | Apache-2.0 | extra lit | allowed |
| filelock | 4.2.0 | MIT | extra lit, through fastembed | allowed |
| flatbuffers | 25.12.19 | Apache 2.0 | extra lit, through fastembed | allowed |
| flexcache | 0.3 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam | allowed |
| flexparser | 0.4 | BSD-3-Clause | the simulation workers, through biorefineries, biosteam | allowed |
| flexsolve | 0.5.10 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| fluids | 1.3.1 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| fonttools | 4.67.0 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| fsspec | 2026.9.0 | BSD-3-Clause | extra lit, through fastembed | allowed |
| future | 1.0.0 | MIT | the simulation workers, through cobra | allowed |
| google-auth | 2.62.0 | Apache 2.0 | extra lit, through sci-rag-kit | allowed |
| google-genai | 2.34.0 | Apache-2.0 | extra lit, through sci-rag-kit | allowed |
| graphviz | 0.21 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| greenlet | 3.5.6 | MIT AND PSF-2.0 | service, through sqlalchemy | allowed |
| h11 | 0.16.0 | MIT | service, through anthropic, httpx, uvicorn | allowed |
| hensmith | 0.1.2 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| hf-xet | 1.7.0 | Apache-2.0 | extra lit, through fastembed | allowed |
| httpcore | 1.0.9 | BSD-3-Clause | service, through httpx | allowed |
| httpcore2 | 2.12.0 | BSD-3-Clause | service, through anthropic | allowed |
| httptools | 0.8.0 | MIT | service, through uvicorn | allowed |
| httpx | 0.28.1 | BSD-3-Clause | service | allowed |
| httpx2 | 2.12.0 | BSD-3-Clause | service, through anthropic | allowed |
| huggingface_hub | 1.33.0 | Apache-2.0 | extra lit, through fastembed | allowed |
| idna | 3.19 | BSD-3-Clause | service, through anthropic, fastapi, httpx, uvicorn | allowed |
| ImageIO | 2.38.1 | BSD-2-Clause | the simulation workers, through biorefineries, biosteam | allowed |
| importlib_metadata | 9.0.1 | Apache-2.0 | the simulation workers, through biorefineries, biosteam | allowed |
| iniconfig | 2.3.0 | MIT | tests, through pytest | allowed |
| ipython | 9.17.1 | BSD-3-Clause | the simulation workers, through biorefineries, biosteam | allowed |
| ipython_pygments_lexers | 1.1.1 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam | allowed |
| jedi | 0.20.1 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| jiter | 0.16.0 | MIT | service, through anthropic | allowed |
| joblib | 1.6.0 | BSD-3-Clause | the simulation workers, through biorefineries | allowed |
| jsonschema | 4.26.0 | MIT | extra agent, through mcp; extra lit, through sci-rag-kit; the simulation workers | allowed |
| jsonschema-specifications | 2025.9.1 | MIT | extra agent, through mcp; extra lit, through sci-rag-kit; the simulation workers, through jsonschema | allowed |
| kiwisolver | 1.5.1 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam | allowed |
| llvmlite | 0.50.0 | BSD-2-Clause AND Apache-2.0 WITH LLVM-exception | the simulation workers, through biorefineries, biosteam | allowed |
| loguru | 0.7.3 | License :: OSI Approved :: MIT License | extra lit, through fastembed | allowed |
| Mako | 1.4.3 | MIT | service, through alembic | allowed |
| markdown-it-py | 4.2.0 | License :: OSI Approved :: MIT License | extra lit, through sci-rag-kit; the simulation workers, through cobra | allowed |
| MarkupSafe | 3.0.4 | BSD-3-Clause | service, through alembic | allowed |
| matplotlib | 3.11.2 | License :: OSI Approved :: Python Software Foundation License | the simulation workers, through biorefineries, biosteam | allowed |
| matplotlib-inline | 0.2.2 | BSD-3-Clause | the simulation workers, through biorefineries, biosteam | allowed |
| mcp | 2.3.0 | MIT | extra agent; extra lit, through sci-rag-kit | allowed |
| mcp-types | 2.3.0 | MIT | extra agent, through mcp; extra lit, through sci-rag-kit | allowed |
| mdurl | 0.1.2 | License :: OSI Approved :: MIT License | extra lit, through sci-rag-kit; the simulation workers, through cobra | allowed |
| mmh3 | 5.3.1 | License :: OSI Approved :: MIT License | extra lit, through fastembed | allowed |
| mpmath | 1.3.0 | License :: OSI Approved :: BSD License | the simulation workers, through cobra | allowed |
| multiprocess | 0.70.19 | BSD-3-Clause | the simulation workers, through biorefineries | allowed |
| narwhals | 2.27.1 | MIT | the simulation workers, through biorefineries | allowed |
| numba | 0.68.0 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam | allowed |
| numpoly | 1.3.9 | BSD-2-Clause | the simulation workers, through biorefineries, biosteam | allowed |
| numpy | 2.5.2 | BSD-3-Clause AND 0BSD AND MIT AND Zlib AND CC0-1.0 | service, through biopython, rank-bm25 | allowed |
| onnxruntime | 1.31.0 | MIT License | extra lit, through fastembed | allowed |
| openai | 3.42.1 | Apache-2.0 | extra lit, through sci-rag-kit | allowed |
| openpyxl | 3.1.5 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| opentelemetry-api | 1.45.1 | Apache-2.0 | extra agent, through mcp; extra lit, through sci-rag-kit | allowed |
| optlang | 1.9.1 | Apache-2.0 | the simulation workers, through cobra | allowed |
| packaging | 26.3 | Apache-2.0 OR BSD-2-Clause | tests, through pytest; extra lit, through fastembed; the simulation workers, through biorefineries, biosteam | allowed |
| pandas | 2.3.3 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam, cobra | allowed |
| parso | 0.8.7 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| pexpect | 4.9.0 | ISC license | the simulation workers, through biorefineries, biosteam | allowed |
| pgvector | 0.5.1 | MIT | extra lit, through sci-rag-kit | allowed |
| pillow | 12.3.0 | MIT-CMU | extra lit, through fastembed; the simulation workers, through biorefineries, biosteam | allowed |
| Pint | 0.26.1 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam | allowed |
| platformdirs | 4.13.0 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| pluggy | 1.6.0 | MIT | tests, through pytest | allowed |
| prompt_toolkit | 3.0.53 | License :: OSI Approved :: BSD License | extra lit, through sci-rag-kit; the simulation workers, through biorefineries, biosteam | allowed |
| protobuf | 7.36.2 | 3-Clause BSD License | extra lit, through fastembed | allowed |
| psutil | 7.2.2 | BSD-3-Clause | the simulation workers, through biorefineries, biosteam | allowed |
| ptyprocess | 0.7.0 | License :: OSI Approved :: ISC License (ISCL) | the simulation workers, through biorefineries, biosteam | allowed |
| pure_eval | 0.2.4 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| py_rust_stemmers | 0.1.8 | no licence metadata | extra lit, through fastembed | accepted by Sean Creighton on 2026-10-15 |
| pyasn1 | 0.6.5 | BSD-2-Clause | extra lit, through sci-rag-kit | allowed |
| pyasn1_modules | 0.4.2 | License :: OSI Approved :: BSD License | extra lit, through sci-rag-kit | allowed |
| pycparser | 3.11 | BSD-3-Clause | extra agent, through mcp; extra lit, through sci-rag-kit | allowed |
| pydantic | 2.13.4 | MIT | service | allowed |
| pydantic_core | 2.46.4 | MIT | service, through anthropic, fastapi, pydantic | allowed |
| pydantic-settings | 2.16.2 | MIT | extra lit, through sci-rag-kit | allowed |
| pydot | 4.0.1 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| pyglet | 2.1.19 | no licence metadata | the simulation workers, through biorefineries, biosteam | accepted by Sean Creighton on 2026-10-15 |
| Pygments | 2.21.0 | BSD-2-Clause | tests, through pytest; extra lit, through sci-rag-kit; the simulation workers, through biorefineries, biosteam, cobra | allowed |
| PyJWT | 2.15.1 | MIT | extra agent, through mcp; extra lit, through sci-rag-kit | allowed |
| pyparsing | 3.3.3 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| pypdf | 6.21.1 | BSD-3-Clause | service | allowed |
| pytest | 9.1.1 | MIT | tests | allowed |
| python-dateutil | 2.9.0.post0 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam, cobra | allowed |
| python-dotenv | 1.2.3 | BSD-3-Clause | service | allowed |
| python-libsbml | 5.21.2 | LGPL | the simulation workers, through cobra | accepted by Sean Creighton on 2026-10-15 |
| python-multipart | 0.0.32 | Apache-2.0 | service | allowed |
| pytz | 2026.5 | MIT | the simulation workers, through biorefineries, biosteam, cobra | allowed |
| PyYAML | 6.0.3 | MIT | service | allowed |
| questionary | 2.1.1 | MIT | extra lit, through sci-rag-kit | allowed |
| rank-bm25 | 0.2.2 | Apache2.0 | service | allowed |
| referencing | 0.37.0 | MIT | extra agent, through mcp; extra lit, through sci-rag-kit; the simulation workers, through jsonschema | allowed |
| requests | 2.34.2 | Apache-2.0 | extra lit, through fastembed, sci-rag-kit | allowed |
| rich | 15.0.0 | MIT | extra lit, through sci-rag-kit; the simulation workers, through cobra | allowed |
| rpds-py | 2026.9.1 | MIT | extra agent, through mcp; extra lit, through sci-rag-kit; the simulation workers, through jsonschema | allowed |
| ruamel.yaml | 0.19.1 | MIT | the simulation workers, through cobra | allowed |
| SALib | 1.6.0 | MIT | the simulation workers, through biorefineries | allowed |
| sci-rag-kit | 0.5.0 | BSD-3-Clause | extra lit | allowed |
| scikit-learn | 1.9.1 | BSD-3-Clause | the simulation workers, through biorefineries | allowed |
| scipy | 1.18.1 | License :: OSI Approved :: BSD License | the simulation workers | allowed |
| seaborn | 0.13.2 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries | allowed |
| setuptools | 84.0.0 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| shellingham | 1.5.4 | License :: OSI Approved :: ISC License (ISCL) | extra lit, through sci-rag-kit | allowed |
| six | 1.17.0 | MIT | the simulation workers, through biorefineries, biosteam, cobra | allowed |
| sniffio | 1.3.1 | MIT OR Apache-2.0 | service, through anthropic | allowed |
| SQLAlchemy | 2.1.6 | MIT | service | allowed |
| sse-starlette | 3.5.0 | BSD-3-Clause | extra agent, through mcp; extra lit, through sci-rag-kit | allowed |
| stack-data | 0.6.3 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| starlette | 1.6.0 | BSD-3-Clause | service, through fastapi | allowed |
| structlog | 26.1.0 | MIT OR Apache-2.0 | extra lit, through sci-rag-kit | allowed |
| swiglpk | 5.0.13 | GPL v3 | the simulation workers, through cobra | accepted by Sean Creighton on 2026-10-15 |
| sympy | 1.14.0 | License :: OSI Approved :: BSD License | the simulation workers, through cobra | allowed |
| tenacity | 9.1.4 | Apache 2.0 | extra lit, through sci-rag-kit | allowed |
| thermo | 0.6.1 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| thermosteam | 0.54.2 | MIT | the simulation workers, through biorefineries, biosteam | allowed |
| threadpoolctl | 3.7.0 | BSD-3-Clause | the simulation workers, through biorefineries | allowed |
| tokenizers | 0.23.3 | License :: OSI Approved :: Apache Software License | extra lit, through fastembed | allowed |
| tqdm | 4.70.1 | MPL-2.0 AND MIT | extra lit, through fastembed | accepted by Sean Creighton on 2026-10-15 |
| traitlets | 5.16.1 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam | allowed |
| truststore | 0.10.4 | MIT | service, through anthropic | allowed |
| typer | 0.27.3 | MIT | extra lit, through sci-rag-kit | allowed |
| typing_extensions | 4.16.0 | PSF-2.0 | service, through alembic, anthropic, fastapi, httpx, pydantic, sqlalchemy, uvicorn | allowed |
| typing-inspection | 0.4.4 | MIT | service, through anthropic, fastapi, pydantic | allowed |
| tzdata | 2026.5 | Apache-2.0 | the simulation workers, through biorefineries, biosteam, cobra | allowed |
| urllib3 | 2.8.0 | MIT | extra lit, through fastembed, sci-rag-kit | allowed |
| uvicorn | 0.52.4 | BSD-3-Clause | service | allowed |
| uvloop | 0.22.1 | MIT License | service, through uvicorn | allowed |
| watchfiles | 1.2.0 | MIT | service, through uvicorn | allowed |
| wcwidth | 0.9.2 | License :: OSI Approved :: MIT License | extra lit, through sci-rag-kit; the simulation workers, through biorefineries, biosteam | allowed |
| websockets | 17.0.1 | BSD-3-Clause | service, through uvicorn | allowed |
| xlrd | 2.0.2 | License :: OSI Approved :: BSD License | the simulation workers, through biorefineries, biosteam | allowed |
| zipp | 4.1.1 | MIT | the simulation workers, through biorefineries, biosteam | allowed |

`openferment-core`, the project itself, is skipped by name: the repository declares no licence yet.

## The browser app (JavaScript production dependencies)

| Package | Version | Licence | Used by | Passes as |
|---|---|---|---|---|
| @fontsource/ibm-plex-mono | 5.3.0 | OFL-1.1 | browser app | allowed |
| @fontsource/ibm-plex-sans | 5.3.0 | OFL-1.1 | browser app | allowed |
| @fontsource/spectral | 5.3.0 | OFL-1.1 | browser app | allowed |
| @types/prop-types | 15.7.15 | MIT | browser app, through zustand | allowed |
| @types/react | 18.3.31 | MIT | browser app, through zustand | allowed |
| csstype | 3.2.3 | MIT | browser app, through zustand | allowed |
| js-tokens | 4.0.0 | MIT | browser app, through lucide-react | allowed |
| loose-envify | 1.4.0 | MIT | browser app, through lucide-react, react-dom | allowed |
| lucide-react | 0.462.0 | ISC | browser app | allowed |
| react | 18.3.1 | MIT | browser app | allowed |
| react-dom | 18.3.1 | MIT | browser app | allowed |
| scheduler | 0.23.2 | MIT | browser app, through react-dom | allowed |
| zustand | 5.0.14 | MIT | browser app | allowed |

## Accepted by a person

| Package | Licence | Accepted by | Date | Why |
|---|---|---|---|---|
| certifi | MPL-2.0 | Sean Creighton | 2026-10-14 | Mozilla's bundle of trusted HTTPS certificates, read unmodified by httpx and httpcore when Intake calls Europe PMC and Crossref; MPL-2.0 binds only the files it covers. |
| cobra | LGPL-2.0-or-later OR GPL-2.0-or-later | Sean Creighton | 2026-10-15 | Flux balance analysis for geneOS's yield ceilings, imported in the geneOS worker process alone; accepted under D4 for this research prototype, to revisit before hosted or commercial use. |
| py-rust-stemmers | no licence metadata | Sean Creighton | 2026-10-15 | fastembed's word stemmer for its sparse models, used unmodified in the rag extra; its metadata states no licence, and its repository (github.com/qdrant/py-rust-stemmers) carries an MIT LICENSE, read 2026-10-15. |
| pyglet | no licence metadata | Sean Creighton | 2026-10-15 | thermosteam's dependency, pulled in by BioSTEAM in the sim extra and loaded in the Proforma worker; its metadata states no licence, and its repository (github.com/pyglet/pyglet) carries a BSD 3-clause LICENSE, read 2026-10-15. |
| python-libsbml | LGPL | Sean Creighton | 2026-10-15 | Reads SBML model files for cobra in the geneOS worker process alone; accepted under D4 for this research prototype, to revisit before hosted or commercial use. |
| swiglpk | GPL v3 | Sean Creighton | 2026-10-15 | GLPK, cobra's default linear-programming solver, loaded in the geneOS worker process alone; accepted under D4 for this research prototype, to revisit before hosted or commercial use. |
| tqdm | MPL-2.0 AND MIT | Sean Creighton | 2026-10-15 | The progress bar fastembed and huggingface_hub show while a model file downloads, used unmodified in the rag extra; MPL-2.0 binds only the files it covers. |

## Model files read as data

Downloaded into `core/data/models/`, which git ignores, or shipped inside a package; read by the
geneOS worker alone.

| File | Licence | Source | Revision | sha256 | Accepted by | Date | Why |
|---|---|---|---|---|---|---|---|
| Yeast9 | CC-BY-4.0 | github.com/SysBioChalmers/yeast-GEM, model/yeast-GEM.xml (release v9.1.1) | 2d594ae1c4a2d550ccef120d96a58c7bbf586255 | 30842b15eefb0ef7e36cbdea86a9efddfacf69a871c8b054165faa9af9f6c8eb | Sean Creighton | 2026-10-20 | Yeast9, the consensus genome-scale reconstruction of Saccharomyces cerevisiae (Zhang et al., Molecular Systems Biology 2024, doi:10.1038/s44320-024-00060-7), fetched by pnpm geneos:fetch into core/data/models/ and read as data by the geneOS worker for an ethanol ceiling. Sean named it in his instruction of 2026-10-20 for the yeast-ethanol demo. The repository's LICENSE.md is CC-BY-4.0, read 2026-10-20: a use credits Zhang et al. and the yeast-GEM community, which the shelf's notes and every result's basis do. |
| iMM904 | BiGG Models terms: educational, research and non-profit use; commercial use by agreement with UC San Diego | bigg.ucsd.edu/static/models/iMM904.xml (BiGG Models; Mo, Palsson and Herrgård, BMC Systems Biology 2009, PMID 19321003) | ETag "017c86841952cc365f20a8b466292b31", Last-Modified 2019-11-01 | a4bcff4f8f2228a5b1553264c3bcb1e8a8093907754446007f3f3b529d29d3e1 | Sean Creighton | 2026-10-20 | The genome-scale reconstruction of Saccharomyces cerevisiae S288C as BiGG Models serves it, fetched by pnpm geneos:fetch into core/data/models/ and read as data by the geneOS worker for an ethanol ceiling. Sean named it in his instruction of 2026-10-20 for the yeast-ethanol demo. BiGG's terms (bigg.ucsd.edu/license, read 2026-10-20) permit educational, research and non-profit use without fee, require the copyright notice and the paragraphs after it to travel with every copy, and leave commercial use to an agreement with UC San Diego's Technology Transfer and Intellectual Property Services. Not a permissive licence: the file is not committed, and data-sync carries no model file, so no copy leaves the machine that fetched it. Commercial use is a question for Sean before any such use. |

## Vendored source

Copied into the repository unmodified at a pinned commit, with its LICENSE beside it.

| Code | Licence | Source | Revision | Directory | Left out | Why |
|---|---|---|---|---|---|---|
| pisces_sff | MIT | github.com/sustainability-software-lab/pisces-standard-flowsheet-format, the pisces_sff package (SFF schema 0.2.4) | e236e3250414f45cf9fd7b8b854f1afc67fc2cad | `core/vendor/pisces_sff` | export/exported_flowsheets/ and export/models/: the reference flowsheets and the model registry are fetched on demand from the same commit by engine/sff.py, each checked against the sha256 in core/openferment_core/engine/sff_library.json | The PISCES Standard Flowsheet Format toolkit exports a BioSTEAM system to an SFF file, validates it and scores its completeness; it ships no packaging metadata, so it is vendored (execution prompt of 29 October 2026, §4.3 and §8.3). It runs in the Proforma worker alone. |
| sci_rag_migrations | BSD-3-Clause | github.com/sustainability-software-lab/sci-rag-kit, its alembic migrations (Sci RAG Kit 0.5.0) | 26b3990c6264b68f29e833e22b04eb323e06e11b | `core/openferment_core/literature/kit_alembic/versions` | everything but the six migrations: the kit itself is the PyPI package sci-rag-kit 0.5.0 (BSD-3-Clause, held by this ledger like every installed package), and env.py and script.py.mako beside versions/ are openFerment's | Sci RAG Kit's wheel carries src/sci_rag alone, and its schema is made by these migrations, run in a schema of its own by `pnpm db:migrate` (execution prompt of 29 October 2026, §8.2; ADR-002). |
| sci_rag_prompts | BSD-3-Clause | github.com/sustainability-software-lab/sci-rag-kit, the prompt templates of its domain pack | 26b3990c6264b68f29e833e22b04eb323e06e11b | `core/openferment_core/literature/domain/prompts` | the kit's own domain.yaml: domain.yaml beside prompts/ is openFerment's, naming the kinds of things bioprocess development reads about | Sci RAG Kit loads a domain pack from a directory, its prompts by name (`sci_rag.domain.load_domain`); openFerment's pack keeps the kit's prompts beside its own domain file (ADR-002). |

## Map data

Cut by `scripts/atlas-base.mjs`, `scripts/atlas-land.py` and `scripts/atlas-chain.py` into files the browser app carries, so the
map draws with no network.

| Data | Terms | Source | Edition | Files | What it draws |
|---|---|---|---|---|---|
| aqueduct | CC BY 4.0, World Resources Institute; credited on the map as WRI, Aqueduct 4.0 | files.wri.org, Aqueduct 4.0 (Kuzma and others 2023) | version 4.0, data of 5 July 2023, read 27 December 2026 | `src/atlas/chain/tables/water-*.json, src/atlas/chain/areas/water-*.json` | How much of the water a month renews is drawn in each river basin round the four plants (ADR-024). |
| baci | Etalab 2.0, the French Open Licence; credited on the map as CEPII, BACI | www.cepii.fr, BACI, HS22 (Gaulier and Zignago 2010) | 202601, 22 January 2026, years 2022 to 2024, read 27 December 2026 | `src/atlas/chain/tables/world-sent.json, tables/world-brought.json, tables/world-traded.json, tables/world-paid.json, tables/world-ways.json, tables/world-codes.json, tables/ways-*.json` | Who sends each good abroad, who brings it in, and which ways between two countries carry most of it (ADR-024). |
| census-outlines | public domain, a work of the United States government (17 U.S.C. 105); credited on the map | www2.census.gov/geo/tiger, US Census Bureau, cartographic boundary files, 1:5,000,000 | 2025 | `src/atlas/chain/areas/us-corn.json, areas/us-states.json, areas/us-regions.json` | Outlines of counties, states and the energy statistics' regions, for the shaded maps (ADR-024). |
| cropgrids | CC BY 4.0, allowed for this data alone on the owner's word of 27 December 2026 (ADR-023); credited on the map as CROPGRIDS, CC BY 4.0 | figshare, 10.6084/m9.figshare.22491997, Tang and others, Scientific Data 2024 | 1.08 (v9), data year 2020, read 27 December 2026 | `src/atlas/land/world-*.json, region-*.json` | The share of each cell of land that maize, sugarcane, rice or oranges cover, cut to five classes. |
| eia | public domain, a work of the United States government (17 U.S.C. 105); credited on the map | www.eia.gov, US Energy Information Administration, Fuel Ethanol Exports by Destination | 2025, released 30 November 2026, read 27 December 2026 | `src/atlas/land/trade.json` | The five largest destinations of the United States' fuel ethanol, in a lane of their own. |
| eia-chain | public domain, a work of the United States government (17 U.S.C. 105); credited on the map | www.eia.gov, US Energy Information Administration | plants as of 1 January 2026; annual tables for 2025; read 27 December 2026 | `src/atlas/chain/tables/us-ethanol-plants.json, tables/us-ethanol-rail.json, tables/us-ethanol-blended.json, tables/us-ethanol-exports.json` | Every fuel ethanol plant with its capacity, ethanol moved by rail, blended by region and sent abroad (ADR-024). |
| epe | CC BY 4.0, Empresa de Pesquisa Energética; credited on the map | www.epe.gov.br, Análise de Conjuntura dos Biocombustíveis, open data | base year 2025, August 2026, read 27 December 2026 | `src/atlas/chain/tables/br-ethanol-made.json, tables/br-cane-milled.json, tables/br-ethanol-trade.json, tables/br-ethanol-sent.json, tables/br-ethanol-months.json, tables/br-cellulosic-plants.json` | Cane milled, ethanol made and sent abroad in Brazil, and its plants for ethanol from cane fibre (ADR-024). |
| faostat | CC BY 4.0, Food and Agriculture Organization of the United Nations; credited on the map as FAO, FAOSTAT | bulks-faostat.fao.org, Crops and livestock products | bulk file of 31 December 2025, year 2024, read 27 December 2026 | `src/atlas/chain/tables/world-grown.json` | What each country grew of twelve crops, and made of raw sugar, molasses and beer (ADR-024). |
| ibge | Creative Commons, compatible with CC BY 4.0 in IBGE's own words; credited on the map | www.ibge.gov.br, Malha Municipal Digital | 2025, read 27 December 2026 | `src/atlas/chain/areas/br-piracicaba.json, areas/br-limeira.json` | The outlines of Piracicaba and Limeira, the municipalities two plants stand in (ADR-024). |
| natural-earth | public domain (naturalearthdata.com, terms of use); credited on the map as Made with Natural Earth | github.com/nvkelso/natural-earth-vector, geojson/ | 5.2.0-pre, read 26 December 2026; shaded relief 3.2.0 and ports, read 27 December 2026 | `src/atlas/base/world.json, region-*.json, ports.json, relief-*.webp, src/atlas/chain/tables/world-countries.json` | Land, water, borders, towns, roads, rail and ports: 1:50 million for the world and 1:10 million round each reference site, over shaded relief. |
| queensland | CC BY 4.0, State of Queensland; credited on the map | www.data.qld.gov.au, Queensland Government open data portal: Sugar mills, Railways, and Biofuels mandate returns | sugar mills of 17 May 2013; railways as served; returns to June 2026; read 27 December 2026 | `src/atlas/chain/tables/au-sugar-mills.json, tables/au-queensland-blends.json, areas/au-cane-rail.json` | Queensland's raw sugar mills, the railways that carry cane to them, and the ethanol in its petrol (ADR-024). |
| tiger-line | public domain, a work of the United States government (17 U.S.C. 105); credited on the map | www2.census.gov/geo/tiger, US Census Bureau TIGER/Line Shapefiles | 2024 | `src/atlas/base/county-*.json` | The main roads and rail of Hamilton County, Iowa. |
| usda-ers | public domain, a work of the United States government (17 U.S.C. 105); credited on the map | www.ers.usda.gov, USDA Economic Research Service, Feed Grains Yearbook and US Bioenergy Statistics | 10 December 2026 and 16 October 2026, read 27 December 2026 | `src/atlas/chain/tables/us-corn-use.json, tables/us-ddgs-exports.json, tables/us-ddgs-use.json` | What the country does with its corn, and where its distillers grains go (ADR-024). |
| usda-fas | public domain, a work of the United States government (17 U.S.C. 105); credited on the map | apps.fas.usda.gov, USDA Foreign Agricultural Service, Biofuels Annual for Australia, Brazil and India, and Citrus Annual for Brazil | AS2022-0029, BR2025-0030, IN2024-0024 and BR2025-0052, read 27 December 2026 | `src/atlas/chain/tables/au-petrol-states.json, tables/au-fuel-ethanol.json, tables/br-cellulosic.json, tables/in-ethanol.json, tables/in-ethanol-feedstock.json, tables/br-oranges.json` | Fuel ethanol made and burnt in three countries, and what it is made from; the oranges Brazil grew and sent to its mills (ADR-024). |
| usda-nass | public domain, a work of the United States government (17 U.S.C. 105); credited on the map | www.nass.usda.gov/datasets and esmis.nal.usda.gov, USDA National Agricultural Statistics Service, Quick Stats and Grain Crushings | crops file of 26 December 2026; monthly releases of 2026; read 27 December 2026 | `src/atlas/chain/tables/us-corn-county.json, tables/us-corn-stocks-iowa.json, tables/us-coproducts.json` | Corn each county grew, Iowa's stocks at each quarter, and what ethanol plants make beside ethanol (ADR-024). |
| usgs-water | CC0 1.0 and public domain, works of the United States government (17 U.S.C. 105); credited on the map as USGS | doi.org/10.5066/P14WTLVD, Industrial water use for 2020; hydro.nationalmap.gov, Watershed Boundary Dataset | data release of 22 April 2026, and the boundaries as served, read 27 December 2026 | `src/atlas/chain/tables/us-industrial-water.json, tables/us-watershed.json` | What factories draw for themselves in the counties round Jewell, and the land that drains past it (ADR-024). |
