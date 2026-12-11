# Messung je Frage (11.12.2026)

Gleiche 10 Fragen, drei Varianten des Prompts (System-Prompt + Kontext + Frage, Tokens nach o200k geschätzt):

- **Volltext roh**: alle Notizen unverändert in den Prompt (die naive Variante „ganzen Vault einfügen“).
- **RAG roh**: die 6 besten Abschnitte als Original-Markdown.
- **Kurzfassung + RAG kompakt**: Kurzfassungen wählen die Notizen aus (Einbettung), die 6 besten Abschnitte gehen im Kompaktformat in den Prompt. Die Kurzfassungen selbst werden nicht mitgeschickt (ein erster Versuch mit Kurzfassungen im Prompt war größer als RAG roh).

Suche: `nomic-embed-text` über Ollama, zweistufig (Kurzfassung → Notiz, dann Abschnitt mit Bonus für ausgewählte Notizen), Vektorsuche im Code. Befehl: `bun packages/server/src/bench.ts --notes <dir> --questions <json> [--files <liste>] [--model <id>]`.

## Privater Vault (543 Notizen)

Fragen aus den Bereichen technik und game; im Repo nur Bereich und Zahlen, keine Fragetexte.

Notizen: 543 · Abschnitte: 4.749 · Einbettung: ollama:nomic-embed-text · Top-k: 6 Abschnitte

| Frage | Volltext roh | RAG roh | Kurzfassung + RAG kompakt | Ersparnis ggü. RAG roh | ggü. Volltext | Treffer |
|---|---:|---:|---:|---:|---:|:-:|
| F1 technik/ki | 1.589.791 | 2.704 | 2.508 | 7.2 % | 99.8 % | ja |
| F2 technik/ki | 1.589.793 | 2.603 | 2.479 | 4.8 % | 99.8 % | ja |
| F3 technik/programmierung | 1.589.795 | 1.887 | 1.681 | 10.9 % | 99.9 % | ja |
| F4 game | 1.589.795 | 1.232 | 1.116 | 9.4 % | 99.9 % | ja |
| F5 game | 1.589.796 | 2.693 | 2.606 | 3.2 % | 99.8 % | ja |
| F6 game | 1.589.794 | 1.959 | 1.842 | 6.0 % | 99.9 % | nein |
| F7 game | 1.589.792 | 2.569 | 2.463 | 4.1 % | 99.8 % | ja |
| F8 technik/webseiten | 1.589.792 | 1.637 | 1.526 | 6.8 % | 99.9 % | ja |
| F9 game | 1.589.794 | 2.207 | 1.991 | 9.8 % | 99.9 % | ja |
| F10 technik/hardware | 1.589.792 | 1.989 | 1.826 | 8.2 % | 99.9 % | ja |
| **Summe** | 15.897.934 | 21.480 | 20.038 | 6.7 % | 99.9 % | 9/10 |

F6 verfehlt: Die Abschnitte kamen aus Nachbarnotizen desselben Themas, nicht aus der erwarteten Notiz.

## Beispielordner `examples/notes` (12 Notizen, reproduzierbar)

Fragen: `examples/questions.json`.

Notizen: 12 · Abschnitte: 32 · Einbettung: ollama:nomic-embed-text · Top-k: 6 Abschnitte

| Frage | Volltext roh | RAG roh | Kurzfassung + RAG kompakt | Ersparnis ggü. RAG roh | ggü. Volltext | Treffer |
|---|---:|---:|---:|---:|---:|:-:|
| F1: Which tram should I take in Lisbon instead of tram 28? | 1.719 | 425 | 397 | 6.6 % | 76.9 % | ja |
| F2: How much water goes into the sourdough bread? | 1.717 | 485 | 413 | 14.8 % | 75.9 % | ja |
| F3: How often do I feed the sourdough starter? | 1.717 | 632 | 551 | 12.8 % | 67.9 % | ja |
| F4: How do I keep database data when a Docker container is removed? | 1.719 | 459 | 421 | 8.3 % | 75.5 % | ja |
| F5: How can I make SQLite bulk inserts faster? | 1.715 | 379 | 347 | 8.4 % | 79.8 % | ja |
| F6: What does noUncheckedIndexedAccess do in TypeScript? | 1.717 | 407 | 373 | 8.4 % | 78.3 % | ja |
| F7: How long is a run in week 4 of the 5k plan? | 1.722 | 659 | 583 | 11.5 % | 66.1 % | ja |
| F8: Until what time is caffeine okay for good sleep? | 1.716 | 653 | 577 | 11.6 % | 66.4 % | ja |
| F9: When should I plant out tomatoes? | 1.713 | 650 | 574 | 11.7 % | 66.5 % | ja |
| F10: How do I undo the last git commit but keep the changes? | 1.719 | 473 | 434 | 8.2 % | 74.8 % | ja |
| **Summe** | 17.174 | 5.222 | 4.670 | 10.6 % | 72.8 % | 10/10 |

## Echte Werte vom Modell (qwen3:4b lokal, Beispielordner)

Jede Frage wurde in beiden Modi beantwortet; die Eingabe-Tokens meldet Ollama selbst. Summe: RAG roh 5.499 → kompakt 4.959 Tokens = **9,8 % weniger**, passend zur Schätzung (10,6 %). Die Ausgabe-Tokens enthalten das Nachdenken des Modells und schwanken unabhängig vom Modus.



| Frage | RAG roh | RAG kompakt | Ersparnis | Ausgabe roh | Ausgabe kompakt |
|---|---:|---:|---:|---:|---:|
| F1 | 469 | 438 | 6.6 % | 315 | 313 |
| F2 | 523 | 451 | 13.8 % | 323 | 269 |
| F3 | 673 | 593 | 11.9 % | 377 | 248 |
| F4 | 485 | 447 | 7.8 % | 387 | 289 |
| F5 | 398 | 367 | 7.8 % | 131 | 423 |
| F6 | 418 | 388 | 7.2 % | 200 | 256 |
| F7 | 686 | 612 | 10.8 % | 392 | 518 |
| F8 | 680 | 606 | 10.9 % | 287 | 186 |
| F9 | 677 | 603 | 10.9 % | 320 | 256 |
| F10 | 490 | 454 | 7.3 % | 202 | 407 |

### Antworten (Auszug: beide Modi liefern inhaltlich gleiche Antworten)

**F1: Which tram should I take in Lisbon instead of tram 28?**

- roh: Tram 12 [1]
- kompakt: Take tram 12 instead [1]

**F2: How much water goes into the sourdough bread?**

- roh: 350 g [2]
- kompakt: 350 g [2]

**F3: How often do I feed the sourdough starter?**

- roh: Once a day [1].
- kompakt: Once a day (when kept at room temperature), or weekly (if moved to the fridge). [1]

**F4: How do I keep database data when a Docker container is removed?**

- roh: Use a named volume (e.g., `-v data:/var/lib/data`) [1].
- kompakt: Use a named volume (`-v data:/var/lib/data`) for databases [1].

**F5: How can I make SQLite bulk inserts faster?**

- roh: Wrap bulk inserts in one transaction; this is often 100× faster than single inserts. [1]
- kompakt: Wrap bulk inserts in one transaction; this is often 100× faster than single inserts. [1]

**F6: What does noUncheckedIndexedAccess do in TypeScript?**

- roh: `noUncheckedIndexedAccess` makes `arr[i]` possibly `undefined`, which catches many bugs [1].
- kompakt: `noUncheckedIndexedAccess` makes `arr[i]` possibly `undefined`, which catches many bugs [1].

**F7: How long is a run in week 4 of the 5k plan?**

- roh: 5 minutes [1]
- kompakt: 5 minutes [1]

**F8: Until what time is caffeine okay for good sleep?**

- roh: Until 2 pm [1].
- kompakt: Until 2 pm [1]

**F9: When should I plant out tomatoes?**

- roh: mid May [1]
- kompakt: mid May [1]

**F10: How do I undo the last git commit but keep the changes?**

- roh: To undo the last git commit but keep the changes, use: `git reset --soft HEAD~1` This command reverts the last commit but keeps your changes staged [1].
- kompakt: Use `git reset --soft HEAD~1` to undo the last commit but keep the changes [1].


## Testkopie des Vaults (729 Notizen) mit echten Werten von qwen3:4b

Gleiche 10 Fragen (nur Bereich und Zahlen), Testkopie mit mehr Notizen als der erste Lauf. Eingabe-Tokens laut Ollama: RAG roh 26.394 → kompakt 24.312 = **7,9 % weniger**. Treffer 9 von 10.

Notizen: 729 · Abschnitte: 5.632 · Einbettung: ollama:nomic-embed-text · Top-k: 6 Abschnitte

| Frage | Volltext roh | RAG roh | Kurzfassung + RAG kompakt | Ersparnis ggü. RAG roh | ggü. Volltext | Treffer |
|---|---:|---:|---:|---:|---:|:-:|
| F1 technik/ki | 1.771.043 | 2.542 | 2.315 | 8.9 % | 99.9 % | ja |
| F2 technik/ki | 1.771.045 | 2.397 | 2.242 | 6.5 % | 99.9 % | ja |
| F3 technik/programmierung | 1.771.047 | 1.918 | 1.712 | 10.7 % | 99.9 % | ja |
| F4 game | 1.771.047 | 1.263 | 1.147 | 9.2 % | 99.9 % | ja |
| F5 game | 1.771.048 | 1.925 | 1.620 | 15.8 % | 99.9 % | ja |
| F6 game | 1.771.046 | 2.701 | 2.524 | 6.6 % | 99.9 % | nein |
| F7 game | 1.771.044 | 2.600 | 2.494 | 4.1 % | 99.9 % | ja |
| F8 technik/webseiten | 1.771.044 | 2.154 | 2.031 | 5.7 % | 99.9 % | ja |
| F9 game | 1.771.046 | 2.238 | 2.022 | 9.7 % | 99.9 % | ja |
| F10 technik/hardware | 1.771.044 | 2.845 | 2.673 | 6.0 % | 99.8 % | ja |
| **Summe** | 17.710.454 | 22.583 | 20.780 | 8.0 % | 99.9 % | 9/10 |

Eingabe- und Ausgabe-Tokens je Frage:

| Frage | RAG roh | RAG kompakt | Ersparnis | Ausgabe roh | Ausgabe kompakt |
|---|---:|---:|---:|---:|---:|
| F1 technik/ki | 2.917 | 2.663 | 8.7 % | 1.112 | 1.885 |
| F2 technik/ki | 2.807 | 2.641 | 5.9 % | 3.164 | 1.504 |
| F3 technik/programmierung | 2.202 | 1.974 | 10.4 % | 1.492 | 1.322 |
| F4 game | 1.448 | 1.335 | 7.8 % | 1.539 | 1.887 |
| F5 game | 2.296 | 1.946 | 15.2 % | 1.667 | 1.168 |
| F6 game | 3.134 | 2.933 | 6.4 % | 1.972 | 3.981 |
| F7 game | 3.035 | 2.890 | 4.8 % | 1.305 | 1.500 |
| F8 technik/webseiten | 2.505 | 2.356 | 5.9 % | 2.101 | 3.157 |
| F9 game | 2.674 | 2.405 | 10.1 % | 1.683 | 2.458 |
| F10 technik/hardware | 3.376 | 3.169 | 6.1 % | 1.479 | 1.463 |

## Bewertung

- Gegenüber dem Volltext spart die Auswahl **99,9 %** (Vault) bzw. 73 % (kleiner Beispielordner). Das ist der eigentliche Hebel: Ein Vault mit 1,6 Mio. Tokens passt in kein Kontextfenster, eine Frage mit Auswahl braucht rund 2.000 Tokens.
- Das Kompaktformat spart **auf den ausgewählten Abschnitten weitere 6,7 %** (Vault) bzw. 10,6 % (Beispiele), passend zur Formatmessung vom 10.12. (8,3 %).
- Trefferquote: 9 von 10 (Vault) bzw. 10 von 10 (Beispiele) mit gleicher Auswahl in beiden Modi; das Kompaktformat ändert die Auswahl nicht.
