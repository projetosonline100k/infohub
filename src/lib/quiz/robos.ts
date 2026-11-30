// Robôs da Meta (29/11/2026, Davi: "o Facebook manda os robôs dele para consultar e acaba inflando a taxa de visitas").
// Assinatura vista nos dados: o nome da campanha chega com "+" no lugar dos espaços ("Vendas+-+Instalingo+-+..."); de ~1.500 visitas assim,
// nenhuma passou da 1ª tela, clicou na oferta, virou lead ou comprou, enquanto as mesmas campanhas sem "+" andavam normalmente.
// Regra: UTM com essa cara E a sessão não fez nada. Se um dia alguém chegar assim e responder, volta a contar sozinho.
// Nada é apagado do banco: só fica fora das contas. Sem importações: testável.

export interface EventoParaRobo { sessao: string; tipo: string; passo: number; criado_em: string; utm?: { utm_campaign?: string | null; utm_term?: string | null; utm_medium?: string | null } | null }

/** "+" no lugar dos espaços: tem "+" e nenhum espaço de verdade. ("Brasil + EUA" não entra.) */
export function utmDeRobo(utm: EventoParaRobo["utm"]): boolean {
  return [utm?.utm_campaign, utm?.utm_term, utm?.utm_medium].some((v) => !!v && v.includes("+") && !/\s/.test(v));
}

/** Separa as sessões de robô. Fez alguma coisa = chegou à 2ª tela (a 1ª o quiz registra sozinho) ou teve qualquer outro evento (fim, clique, trecho). */
export function separarRobos<T extends EventoParaRobo>(eventos: T[]): { limpos: T[]; robos: { sessao: string; t: number }[] } {
  const suspeitas = new Map<string, number>();
  const agiram = new Set<string>();
  for (const e of eventos) {
    if (utmDeRobo(e.utm)) suspeitas.set(e.sessao, Math.min(suspeitas.get(e.sessao) ?? Infinity, Date.parse(e.criado_em)));
    if (e.tipo === "passo" ? e.passo >= 2 : e.tipo !== "visita") agiram.add(e.sessao);
  }
  for (const s of agiram) suspeitas.delete(s);
  return { limpos: suspeitas.size ? eventos.filter((e) => !suspeitas.has(e.sessao)) : eventos, robos: [...suspeitas].map(([sessao, t]) => ({ sessao, t })) };
}
