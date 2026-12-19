# Pareceres do revisor

Um arquivo por revisão: `AAAA-MM-DD-<assunto>.md`, gravado pelo papel `revisor` (`harness/papeis/revisor.md`) e commitado junto com a mudança.
Mudança de alto risco (lista em `harness/hooks/revisao.py`) só é commitada com parecer mais novo que ela e sem linha `BLOQUEIA`:
`guarda` confere no `git commit` e `cobrar` no fim do turno. São até 2 novas revisões; depois, quem decide é o dono, e a decisão
fica num arquivo novo aqui, com a frase dele.
