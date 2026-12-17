"""Portuguese labels for plan.md and qa.md (Portuguese takes only; English files never pass through here).

Machine-read markers stay in English because the SKILL, qa_checks.write_sections (section headings) and the bench
grep them: FLAGGED, approved cut, silence, clean, the `## Removed-span audit`, `## Restarts still in the cut` and
`## Edge clipping` headings. Everything else a reader sees is Portuguese. Both localizers are idempotent.
"""
import re

NOTE = ("Leia qa/verbatim_cut.txt do começo ao fim antes de mostrar ao usuário; a transcrição do mlx-whisper esconde "
        "repetições, nunca use-a para conferir um corte.")

_REASONS = [("cap_pauses join", "pausa longa (bordas)"), ("cap_pauses silent piece", "pausa longa (trecho mudo)"),
            ("cap_pauses", "pausa longa"), ("repeat", "repetição"), ("restart?", "reinício?"), ("restart", "reinício"),
            ("fragment", "fragmento"), ("silence (", "silêncio ("),
            ("word gap > 1.2s (no matching detected silence)", "pausa entre palavras > 1,2 s")]

_PLAN_LINES = [
    (r"^# Autocut plan: ", "# Plano do autocut: "),
    (r"^- Raw duration: ", "- Duração bruta: "),
    (r"^- Planned duration \(preview\): ", "- Duração prevista (prévia): "),
    (r"^- Saved: ", "- Economia: "),
    (r"^- Sync offset used: (.*)\(detected, confidence", r"- Sincronia aplicada: \1(medida, confiança"),
    (r"\bspread (\S+)ms\)", r"dispersão \1ms)"),
    (r"^- Sync offset used: ", "- Sincronia aplicada: "),
    (r"\(--offset, manual\)", "(--offset, manual)"),
    (r"\(detection FAILED, see info.json sync.error; not applied\)", "(a medição FALHOU, veja info.json sync.error; não aplicada)"),
    (r"\(--no-sync\)", "(--no-sync)"),
    (r"^- Transcript: (.*) \(language arg (\S+), detected (\S+)\)", r"- Transcrição: \1 (idioma pedido \2, detectado \3)"),
    (r"^- Script: none \(stumbles judged without one\)", "- Roteiro: nenhum (gagueiras julgadas sem roteiro)"),
    (r"^- Script: ", "- Roteiro: "),
    (r"\((\d+%) match\)", r"(\1 de coincidência)"),
    (r"; kept (\d+) repeat\(s\) as intended speech", r"; \1 repetição(ões) mantida(s) como fala intencional"),
    (r"\. LOW MATCH for (.*): probably not this take's script", r". POUCA COINCIDÊNCIA com \1: provavelmente não é o roteiro desta gravação"),
    (r"^- Alignment shift \(lang=(\S+), (\d+) words\): start median", r"- Deslocamento do alinhamento (idioma=\1, \2 palavras): início mediana"),
    (r", end median ", ", fim mediana "),
    (r"^## Cuts \(preview of what `tighten: true` will produce at render time\)", "## Cortes (prévia do que o render vai produzir)"),
    (r"^\| timestamp \| action \| reason \| seconds saved \|", "| tempo | ação | motivo | segundos |"),
    (r"^No cuts: no silence or word gap over threshold found in the current `keep` ranges\.", "Sem cortes: nenhum silêncio ou intervalo acima do limite nas faixas `keep` atuais."),
    (r"^Totals: (\d+) cut\(s\), (\S+)s removed\. \(raw - cuts total = planned duration minus the 0\.5s breathing-room tail cut_video\.py adds to the final piece: (.*), planned - 0\.5 = (.*)\)",
     r"Totais: \1 corte(s), \2s removidos. (bruto - cortes = duração prevista menos a cauda de 0,5 s que o cut_video.py acrescenta à última peça: \3, prevista - 0,5 = \4)"),
    (r"^## Stumbles \(applied by default, remove a span from `keep` splits to put it back\)", "## Gagueiras e reinícios (aplicados por padrão; para devolver um trecho, ajuste as faixas `keep`)"),
    (r"^False starts and self-repeats CrisperWhisper's verbatim pass found .*", "Falsos começos e repetições que a passagem literal do CrisperWhisper encontrou e que a transcrição do mlx-whisper alisou (ele prefere a leitura fluente, então uma frase dita duas vezes volta como uma só, sem rastro da primeira tentativa). Já estão fora das faixas `keep` abaixo."),
    (r"^\| span \| dropped \| kept instead \|", "| trecho | cortado | fica |"),
    (r"^### Not applied: fillers and possible restarts .*", "### Não aplicados: hesitações e possíveis reinícios (o tipo aparece na tabela; para aplicar, mova o trecho para os cortes)"),
    (r"^Um, uh, hmm and the like -- flagged for a human ear, never cut automatically\.", "Hesitações ([UH], [UM] e parecidas): marcadas para um ouvido humano, nunca cortadas automaticamente."),
    (r"^\| span \| kind \| text \|", "| trecho | tipo | texto |"),
    (r"^## Restarts \(proposed, review each\)", "## Reinícios (propostos, revise cada um)"),
    (r"^find_restarts.py: a phrase said, abandoned and said again within 12 s.*", "find_restarts_pt.py: uma frase dita, abandonada e dita de novo em até 12 s, nas palavras literais; fica a ÚLTIMA tomada. Aplicados automaticamente: uma palavra + fragmento, e 3 palavras ou mais com a primeira tomada abandonada (fragmento ou pausa) e sem fim de frase no trecho cortado. O resto é proposta. Também entram aqui as tomadas abandonadas em voz alta (\"cancela essa parte\", \"deixa eu ver\"), sempre como proposta. Ouça o contexto e rode o comando para aceitar."),
    (r"^\| span \| status \| dropped \| accept with \|", "| trecho | situação | cortado | aceitar com |"),
    (r"\| applied automatically \|", "| aplicado automaticamente |"),
    (r"\| already dropped in keep \|", "| já fora de `keep` |"),
    (r"\| PROPOSED \|", "| PROPOSTO |"),
    (r"^## Retake proposals \(NOT applied -- edit plan.json to apply\)", "## Propostas de retomada (NÃO aplicadas; edite o plan.json para aplicar)"),
    (r"^\| similarity \| drop candidate \| keep instead \|", "| similaridade | candidato a corte | fica no lugar |"),
    (r"^To accept one: edit plan.json's `keep` list.*", "Para aceitar uma: edite a lista `keep` do plan.json para excluir a faixa candidata (divida a faixa que a contém em duas) e rode --render."),
    (r"^None found\.$", "Nenhum."),
    (r"^## Current keep ranges \(source seconds\)", "## Faixas mantidas (segundos da origem)"),
    (r"\| cut \|", "| corte |"),
]

_QA_LINES = [
    (r"^- Output duration: ", "- Duração da saída: "),
    (r"^- Planned duration \(from plan.json _meta\): (.*), delta ", r"- Duração prevista (do _meta do plan.json): \1, diferença "),
    (r"^- Pieces: ", "- Peças: "),
    (r"^- Longest internal silence: (.*) -- FLAGGED, exceeds 1.5s", r"- Maior silêncio interno: \1 -- FLAGGED, passa de 1,5 s"),
    (r"^- Longest internal silence: ", "- Maior silêncio interno: "),
    (r"^- File size: ", "- Tamanho do arquivo: "),
    (r"^## Sanity frames \(8 evenly spaced\)", "## Quadros de verificação (8, igualmente espaçados)"),
    (r"^Every gap `tighten`/`silence_tighten` removed, checked in isolation .*", "Cada trecho que o `tighten`/`silence_tighten` removeu, conferido isoladamente em busca de fala que sobrou. Leia esta tabela antes de mostrar o `qa.md` ao usuário: uma linha FLAGGED significa que o corte não pode ir ao ar. \"approved cut\" é um corte do plano (gagueira, reinício, pausa); \"silence\" é um trecho mudo, sem Whisper."),
    (r"^\| span \| source range \| duration \| loudest 100ms window \| whisper text \| verdict \|", "| trecho | faixa na origem | duração | janela mais alta de 100 ms | texto do whisper | veredito |"),
    (r"^Sound above -55 dB \(5 ms RMS frames\) running >= 20 ms across a cut edge, scanned on (.*)\.$", r"Som acima de -55 dB (quadros RMS de 5 ms) por 20 ms ou mais atravessando a borda de um corte, medido em \1."),
    (r"^None: no clipped onset or tail\.", "Nenhum: sem início ou final cortado."),
    (r": onset clipped, silence at (\S+) \((\d+) ms of sound before the edge\)", r": início cortado, silêncio em \1 (\2 ms de som antes da borda)"),
    (r": tail clipped, sound continues to (\S+) \((\d+) ms past the edge\)", r": final cortado, o som continua até \1 (\2 ms depois da borda)"),
    (r"^- auto-fixed before render: START (\S+) -> (\S+) \(pinned in plan.json\)", r"- corrigido antes do render: START \1 -> \2 (fixado no plan.json)"),
    (r"^None found\.$", "Nenhum."),
]


def _apply(rules, text):
    out = []
    for line in text.split("\n"):
        for pat, rep in rules:
            line = re.sub(pat, rep, line)
        out.append(line)
    return "\n".join(out)


def _reasons(text):
    """Table rows of the cut list: translate the reason column (third cell) only."""
    out = []
    for line in text.split("\n"):
        m = re.match(r"^(\| \d\d:\d\d\.\d\d-\d\d:\d\d\.\d\d \| (?:cut|corte) \| )(.*?)( \| [\d.]+s \|)$", line)
        if m:
            reason = m.group(2)
            for en, pt in _REASONS:
                reason = reason.replace(en, pt)
            line = m.group(1) + reason + m.group(3)
        out.append(line)
    return "\n".join(out)


def localize_plan_md(text):
    text = _reasons(text)
    text = _apply(_PLAN_LINES, text)
    return re.sub(r"(?m)^(\| \[[\d:.\-]+\] \| )repeat ", r"\1repetição ", re.sub(r"(?m)^(\| \[[\d:.\-]+\] \| )fragment ", r"\1fragmento ", text))


def localize_qa_md(text):
    text = _apply(_QA_LINES, text)
    return text.replace("Read qa/verbatim_cut.txt end to end before showing the user; mlx-whisper transcripts hide repeats, "
                        "never use them to check a cut.", NOTE)
