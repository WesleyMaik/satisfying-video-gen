# Plano — sistema AI-Native de vídeos satisfatórios verticais

Data: 2026-12-17 (America/Manaus). Nome do projeto: a decidir.
Referências analisadas: 12 reels do Instagram enviados por Wesley (metadados,
descrições de mídia e thumbnails; áudio avaliado pelas descrições armazenadas,
não por escuta direta).

## 1. O que os 12 vídeos realmente são

| # | Referência | Duração | Plays | Formato | Mecânica central |
|---|-----------|---------|-------|---------|------------------|
| 1 | @brassarcade `Dg5fmwRBf-L` | 27s | 3,9M | Voxel assembly reveal | Cubos voxel se coletam rolando e montam uma coruja; "WHAT WILL IT BECOME?" |
| 2 | @brassarcade `DhDwflqhY6k` | 16s | 1,8k | Guess the flag (color breakdown) | Tubos com % de cada cor despejam partículas que formam a bandeira (Tunísia) |
| 3 | @brassarcade `DgdD_CXBCUj` | 30s | 1,5k | Odd one out (dados) | Grade 8×10 de dados; um conta para baixo; comentar a coordenada (ex.: C7) |
| 4 | @agro.ilustrado `DfVftGtNuGr` | 82s | 706k | Explainer 3D narrado | Silagem de milho: roteiro + narração PT + cenas 3D + legendas cinéticas |
| 5 | @oyren.ai `DgQx5BhyGSp` | 38s | 4,7M | Swarm RPS elemental | 60 fogo × 60 folha × 60 água se convertem até sobrar um tipo |
| 6 | @merge.ball `DhAy2p3tN9E` | 60s | — | Merge evolution ladder | Bolas-bandeira iguais fundem em países maiores até a "final form" (Rússia), círculo neon |
| 7 | @merge.ball `Dg-GCP7TaLi` | 63s | — | Territory paint battle | 2 bolas pintam grade (Latte × Roast) com power-ups; % de território |
| 8 | @eggsimulation `DfHX-emo5Dy` | 66s | 2,8M | Radial springs escalation | Ovo ricocheteia em molas; +2 molas por volta; padrões geométricos; explosão final |
| 9 | @squar_paper_gamer007 `DgSlQLgzoZ8` | 45s | 10,0M | Maze hunter / last alive | Personagens em labirinto, água subindo, um pega a faca e caça os outros |
| 10 | @physicsversus `Dg8RxzSBj6S` | 13s | 1,5M | Swarm RPS clássico | 60 pedra × 60 papel × 60 tesoura; virada improvável (1 tesoura vence 179 papéis) |
| 11 | @orbarena.battles `DgsJtVnOcWG` | 52s | 2,3M | Orb arena elimination | 8 orbes com score quicam num círculo, trilhas, eliminações anunciadas |
| 12 | @katya.maff `DghYwQJMUKq` | 50s | 57k | Exponential floor race | 1 vermelho ×10 por andar contra 2.000 laranjas fixos, 8 andares; comeback exponencial |

### Leitura estratégica

- **Não são 12 sistemas; são ~6 motores.** Swarm/conversão (5, 10), física com
  colisão e eliminação (6, 7, 9, 11), escalada geométrica/contagem (8, 12),
  puzzle de dados (2, 3), reveal construtivo 3D (1) e explainer narrado (4).
- O formato 4 (agro) é outro pipeline (roteiro, TTS, cenas 3D, legendas).
  Entra como família separada numa fase posterior, não no núcleo satisfatório.
- Quase todos têm: pergunta no frame 1 ("WHO WINS?", "PICK YOUR COLOR"),
  contadores ao vivo, eventos anunciados ("ONLY 1 PAIR LEFT", "X OUT"),
  vencedor claro e CTA de comentário. Isso é o HUD/direção, compartilhável.
- Vários áudios de referência são estridentes (merge, egg). Nossa versão deve
  ser satisfatória de verdade: pops/plucks afinados, não apito contínuo.
- Replicar formato ≠ copiar assets: nada de rostos de líderes (11), marcas ou
  arte dos canais. Temas, personagens e paletas próprios.

## 2. Remotion ou HyperFrames — veredito

**Remotion como núcleo.** Os dois renderizam via Chrome headless + FFmpeg, então
o teto visual é o mesmo; a decisão é de modelo de programação:

- HyperFrames (HeyGen, Apache 2.0, criado em 2026-03, v0.10.46 em 2026-12-15,
  pré-1.0): composição em HTML + timeline GSAP. Excelente para vídeo one-off
  gerado por agente e licença zero em qualquer escala. Mas composição não é
  TypeScript: sem TSDoc, sem importar pacotes do Turborepo, tipos só via JSON
  de variáveis. Fere o requisito explícito de TS/TSDoc/SOLID.
- Remotion (desde 2020, v4.0.550): componente React tipado como função pura do
  frame, props com Zod, pacotes compartilhados, Lambda maduro. Licença grátis
  para indivíduo/empresa até 3 pessoas (inclui monetização); acima disso,
  US$ 25/mês por criador ou modelo por render. Para a operação atual: custo 0.
- Física e SFX são responsabilidade nossa nos dois casos; nenhum entrega pronto.
- Mitigação: engine de simulação e áudio em pacotes TS puros, desacoplados do
  renderer. Trocar para HyperFrames depois vira um adaptador, não reescrita.
- Antes de fechar: spike renderizando a mesma cena de 60s (física + neon + SFX)
  nos dois, medindo tempo/RAM nesta máquina (4 CPU, ~7,8 GB, sem GPU garantida).

Fontes: github.com/heygen-com/hyperframes, hyperframes.heygen.com,
remotion.dev/docs/license/faq, remotion.dev/docs/media/audio,
remotion.dev/docs/three, remotion.dev/docs/lambda.

## 3. Arquitetura proposta (Turborepo)

Princípio central: **simular primeiro, renderizar depois.** A simulação é TS
puro, determinístico (seed), timestep fixo, e produz uma timeline de estados +
log de eventos (colisão, conversão, eliminação, merge, power-up, vitória).
Vídeo, HUD, partículas e SFX consomem a mesma timeline — sincronia por
construção, e dá para minerar seeds sem renderizar nada.

```text
apps/
  studio/        Remotion Studio: compositions registradas a partir do registry
  cli/           generate | simulate | render | batch | qa (Node, tipado)
packages/
  core/          RNG com seed, matemática, timeline, eventos, schemas (Zod)
  sim/           física 2D leve, spatial hash, agentes, colisões
  formats/       um módulo por formato, atrás de uma interface única
  render/        primitivas canvas: neon/glow, trilhas, partículas, HUD, temas
  audio/         síntese procedural de SFX, mixagem, loudness
  ai/            brief -> parâmetros, seed scoring, metadados (provider-agnostic)
  qa/            ffprobe, loudness, frames de controle, checks de duração/loop
  config/        tsconfig, eslint, prettier compartilhados
assets/          fontes, sprites, samples licenciados (com registro de licença)
```

Regras de código: tudo em inglês; TSDoc em APIs públicas; sem comentários
óbvios; SOLID na fronteira dos formatos (interface + registry, aberto para
novos formatos sem tocar no núcleo); DRY nos motores compartilhados; KISS/YAGNI
— pacotes só nascem quando há um segundo consumidor real. Começar com
core/sim/formats/render/audio + apps; ai/qa quando o CLI pedir.

### Contrato de um formato

```ts
interface VideoFormat<TParams> {
  readonly id: string;
  readonly paramsSchema: ZodType<TParams>;
  simulate(params: TParams, seed: number): SimulationResult; // timeline + eventos
  readonly Composition: ComponentType<{ result: SimulationResult }>;
  readonly audioMap: AudioMap; // evento -> receita de SFX
  describe(params: TParams, result: SimulationResult): VideoMetadata;
}
```

### Direção para ~60s (o "director")

Simulação pura não garante duração nem drama. O sistema roda N seeds em
segundos (sem render) e pontua candidatas: duração 55–65s, trocas de liderança,
final apertado, densidade de eventos, sem blowout precoce, vencedor com margem
pequena. A IA escolhe tema/parâmetros e a melhor seed; parâmetros iniciais são
ajustados para a duração alvo — sem fingir resultado.

Estrutura alvo: hook/pergunta 0–2s, setup e escolha de lado, escalada com
evento a cada 3–5s, virada no meio, clímax 50–57s, vencedor + loop/end card.

### Áudio satisfatório

- Síntese procedural offline em Node (osciladores, ruído filtrado, envelopes):
  pop de conversão, pluck pentatônico cuja altura sobe com combo/tier de merge,
  whoosh, riser pré-clímax, acorde de vitória, pad ambiente generativo.
- Teto de polifonia e throttle por tipo de evento (200 colisões ≠ 200 pops).
- Mixagem com ducking do ambiente sob eventos; loudness alvo ~-14 LUFS,
  true peak ≤ -1 dBTP; validação automática no pacote qa.
- Zero música de terceiros: tudo sintetizado ou sample com licença registrada.

### Visual neon sem matar o render

Canvas 2D dentro do componente Remotion desenhando o estado pré-computado do
frame. Glow via sprites de gradiente radial pré-renderizados + blending
aditivo, trilhas por pontos armazenados, fundo escuro com vinheta. Evitar
`filter: blur` grande por frame. Three.js só onde paga: voxel reveal (1) e,
depois, explainer 3D (4).

## 4. AI-Native de verdade

- `AGENTS.md` na raiz: stack, comandos, convenções, o que nunca fazer.
- Cada formato tem spec em Markdown + schema: um agente cria variante nova
  preenchendo parâmetros, não escrevendo animação frame a frame.
- CLI como ferramenta do agente: `brief -> simulate (seed mining) -> stills de
  controle -> render -> qa -> metadados (título/descrição/hashtags)`.
- Gates humanos: aprovar stills antes do render final e o vídeo antes de postar.
- Git-native: commits atômicos por entrega, branch por formato, renders fora do
  git (`.gitignore`), seeds e parâmetros versionados para reproduzir qualquer vídeo.

## 5. Fases de construção

1. **Spike (validação):** cena de 60s com física + neon + SFX no Remotion e no
   HyperFrames; medir tempo/RAM; confirmar o veredito com dado próprio.
2. **Fundação:** Turborepo, core/sim/render/audio, CLI mínimo, QA básico,
   primeiro formato ponta a ponta: **swarm RPS** (5/10 — motor mais reusável).
3. **Motores 2 e 3:** merge ladder (6) e orb arena (11), reaproveitando física,
   HUD e áudio; depois territory paint (7) e springs (8).
4. **Puzzles e corrida:** flag breakdown (2), odd one out (3), floor race (12).
5. **Especiais:** maze hunter (9, pathfinding), voxel reveal (1, Three.js),
   explainer narrado (4, pipeline próprio com TTS e legendas).
6. **Produção:** batch com seed mining, calendário de temas, metadados,
   publicação assistida com aprovação.

## 6. Riscos e cuidados

- **Monetização/originalidade:** 60s ajuda em algumas plataformas, mas o que
  protege é conteúdo original e variado; validar regras atuais de cada
  plataforma antes de escalar. Evitar rostos de pessoas reais e violência
  gráfica (adaptar o formato 9 para tom leve).
- **Render em máquina modesta:** concorrência ajustada, preview em escala
  reduzida, Lambda como válvula de escape para lote.
- **Licença Remotion:** grátis até 3 pessoas; se virar empresa maior ou SaaS de
  render para terceiros, orçar a licença ou migrar o adaptador.
- **Áudio:** satisfatório ≠ alto; QA de loudness e polifonia desde o dia 1.
