export interface Airport {
  iata: string;
  city: string;
  name: string;
  stateOrCountry: string;
  country: string;
  isInternational: boolean;
  /** Código metropolitano para agrupar múltiplos aeroportos da mesma cidade (ex: SAO = GRU/CGH/VCP, RIO = GIG/SDU) */
  cityGroup?: string;
  /** Indica entrada agregada "Todos os aeroportos" da cidade (ex.: SAO, RIO, NYC, LON, PAR) */
  isMetroGroup?: boolean;
  /** Aeroportos que compõem este grupo metropolitano */
  memberIatas?: string[];
  /** Apelido / destino turístico correspondente quando encontrado por alias (ex.: "Gramado", "Disney") */
  matchedAlias?: string;
  popularEventHub?: string;
}

export const AIRPORTS: Airport[] = [
  // ===========================================================================
  // BRASIL — PRINCIPAIS HUBS E CAPITAIS (TODOS OS ESTADOS)
  // ===========================================================================
  {
    iata: "GRU",
    city: "São Paulo",
    name: "Aeroporto Internacional de Guarulhos",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "SAO",
    popularEventHub: "The Town, Lollapalooza Brasil & Shows Internacionais (Allianz / MorumBIS)",
  },
  {
    iata: "CGH",
    city: "São Paulo",
    name: "Aeroporto de Congonhas",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "SAO",
    popularEventHub: "Acesso rápido a Shows e Eventos Corporativos em SP",
  },
  {
    iata: "VCP",
    city: "Campinas / São Paulo",
    name: "Aeroporto Internacional de Viracopos",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "SAO",
    popularEventHub: "Hub Azul & Festivais do Interior Paulista",
  },
  {
    iata: "GIG",
    city: "Rio de Janeiro",
    name: "Aeroporto Internacional Tom Jobim (Galeão)",
    stateOrCountry: "RJ, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "RIO",
    popularEventHub: "Rock in Rio, Megashows em Copacabana & Réveillon",
  },
  {
    iata: "SDU",
    city: "Rio de Janeiro",
    name: "Aeroporto Santos Dumont",
    stateOrCountry: "RJ, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "RIO",
    popularEventHub: "Acesso central Zona Sul & Marina da Glória",
  },
  {
    iata: "BSB",
    city: "Brasília",
    name: "Aeroporto Internacional Juscelino Kubitschek",
    stateOrCountry: "DF, Brasil",
    country: "Brasil",
    isInternational: false,
    popularEventHub: "Arena BRB Mané Garrincha & Na Praia Festival",
  },
  {
    iata: "CNF",
    city: "Belo Horizonte",
    name: "Aeroporto Internacional de Confins",
    stateOrCountry: "MG, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "BHZ",
    popularEventHub: "Mineirão, Planeta Brasil & Eventos Culturais",
  },
  {
    iata: "PLU",
    city: "Belo Horizonte",
    name: "Aeroporto da Pampulha",
    stateOrCountry: "MG, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "BHZ",
  },
  {
    iata: "CWB",
    city: "Curitiba",
    name: "Aeroporto Internacional Afonso Pena",
    stateOrCountry: "PR, Brasil",
    country: "Brasil",
    isInternational: false,
    popularEventHub: "Pedreira Paulo Leminski & Couto Pereira",
  },
  {
    iata: "POA",
    city: "Porto Alegre",
    name: "Aeroporto Internacional Salgado Filho",
    stateOrCountry: "RS, Brasil",
    country: "Brasil",
    isInternational: false,
    popularEventHub: "Planeta Atlântida & Serra Gaúcha",
  },
  {
    iata: "FLN",
    city: "Florianópolis",
    name: "Aeroporto Internacional Hercílio Luz",
    stateOrCountry: "SC, Brasil",
    country: "Brasil",
    isInternational: false,
    popularEventHub: "Jurerê Internacional & Beach Clubs",
  },
  {
    iata: "SSA",
    city: "Salvador",
    name: "Aeroporto Internacional Deputado Luís Eduardo Magalhães",
    stateOrCountry: "BA, Brasil",
    country: "Brasil",
    isInternational: false,
    popularEventHub: "Festival de Verão Salvador & Carnaval VIP",
  },
  {
    iata: "REC",
    city: "Recife",
    name: "Aeroporto Internacional dos Guararapes",
    stateOrCountry: "PE, Brasil",
    country: "Brasil",
    isInternational: false,
    popularEventHub: "Porto de Galinhas & Grandes Eventos Nordeste",
  },
  {
    iata: "FOR",
    city: "Fortaleza",
    name: "Aeroporto Internacional Pinto Martins",
    stateOrCountry: "CE, Brasil",
    country: "Brasil",
    isInternational: false,
    popularEventHub: "Fortal & Resorts de Luxo",
  },
  {
    iata: "NAT",
    city: "Natal",
    name: "Aeroporto Internacional de São Gonçalo do Amarante",
    stateOrCountry: "RN, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "MCZ",
    city: "Maceió",
    name: "Aeroporto Internacional Zumbi dos Palmares",
    stateOrCountry: "AL, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "JPA",
    city: "João Pessoa",
    name: "Aeroporto Internacional Presidente Castro Pinto",
    stateOrCountry: "PB, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "AJU",
    city: "Aracaju",
    name: "Aeroporto Internacional Santa Maria",
    stateOrCountry: "SE, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "SLZ",
    city: "São Luís",
    name: "Aeroporto Internacional Marechal Cunha Machado",
    stateOrCountry: "MA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "THE",
    city: "Teresina",
    name: "Aeroporto Senador Petrônio Portella",
    stateOrCountry: "PI, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "VIX",
    city: "Vitória",
    name: "Aeroporto Eurico de Aguiar Salles",
    stateOrCountry: "ES, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "GYN",
    city: "Goiânia",
    name: "Aeroporto Internacional Santa Genoveva",
    stateOrCountry: "GO, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CGB",
    city: "Cuiabá",
    name: "Aeroporto Internacional Marechal Rondon",
    stateOrCountry: "MT, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CGR",
    city: "Campo Grande",
    name: "Aeroporto Internacional de Campo Grande",
    stateOrCountry: "MS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "BEL",
    city: "Belém",
    name: "Aeroporto Internacional de Val-de-Cans",
    stateOrCountry: "PA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "MAO",
    city: "Manaus",
    name: "Aeroporto Internacional Eduardo Gomes",
    stateOrCountry: "AM, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "PMW",
    city: "Palmas",
    name: "Aeroporto Brigadeiro Lysias Rodrigues",
    stateOrCountry: "TO, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "PVH",
    city: "Porto Velho",
    name: "Aeroporto Internacional Governador Jorge Teixeira",
    stateOrCountry: "RO, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "RBR",
    city: "Rio Branco",
    name: "Aeroporto Internacional Plácido de Castro",
    stateOrCountry: "AC, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "BVB",
    city: "Boa Vista",
    name: "Aeroporto Internacional Atlas Brasil Cantanhede",
    stateOrCountry: "RR, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "MCP",
    city: "Macapá",
    name: "Aeroporto Internacional Alberto Alcolumbre",
    stateOrCountry: "AP, Brasil",
    country: "Brasil",
    isInternational: false,
  },

  // ===========================================================================
  // BRASIL — REGIONAIS E DESTINOS TURÍSTICOS (SUL, SUDESTE, NORDESTE, CENTRO-OESTE, NORTE)
  // ===========================================================================
  {
    iata: "NVT",
    city: "Navegantes / Balneário Camboriú",
    name: "Aeroporto Internacional Ministro Victor Konder",
    stateOrCountry: "SC, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "JOI",
    city: "Joinville",
    name: "Aeroporto Lauro Carneiro de Loyola",
    stateOrCountry: "SC, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "XAP",
    city: "Chapecó",
    name: "Aeroporto Serafin Enoss Bertaso",
    stateOrCountry: "SC, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "JJG",
    city: "Jaguaruna",
    name: "Aeroporto Regional Sul Humberto Ghizzo Bortoluzzi",
    stateOrCountry: "SC, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CCM",
    city: "Criciúma",
    name: "Aeroporto Diomício Freitas",
    stateOrCountry: "SC, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "IGU",
    city: "Foz do Iguaçu",
    name: "Aeroporto Internacional das Cataratas",
    stateOrCountry: "PR, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "LDB",
    city: "Londrina",
    name: "Aeroporto Governador José Richa",
    stateOrCountry: "PR, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "MGF",
    city: "Maringá",
    name: "Aeroporto Regional Silvio Name Júnior",
    stateOrCountry: "PR, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CAC",
    city: "Cascavel",
    name: "Aeroporto Regional do Oeste",
    stateOrCountry: "PR, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "PGZ",
    city: "Ponta Grossa",
    name: "Aeroporto Comandante Antonio Amilton Beraldo",
    stateOrCountry: "PR, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CXJ",
    city: "Caxias do Sul",
    name: "Aeroporto Regional Hugo Cantergiani",
    stateOrCountry: "RS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "PFB",
    city: "Passo Fundo",
    name: "Aeroporto Lauro Kurtz",
    stateOrCountry: "RS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "PET",
    city: "Pelotas",
    name: "Aeroporto Internacional João Simões Lopes Neto",
    stateOrCountry: "RS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "RIA",
    city: "Santa Maria",
    name: "Aeroporto Municipal de Santa Maria",
    stateOrCountry: "RS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "URG",
    city: "Uruguaiana",
    name: "Aeroporto Internacional Rubem Berta",
    stateOrCountry: "RS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "GEL",
    city: "Santo Ângelo",
    name: "Aeroporto Regional Sepé Tiaraju",
    stateOrCountry: "RS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "BPS",
    city: "Porto Seguro",
    name: "Aeroporto Internacional de Porto Seguro",
    stateOrCountry: "BA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "IOS",
    city: "Ilhéus",
    name: "Aeroporto Jorge Amado",
    stateOrCountry: "BA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "VDC",
    city: "Vitória da Conquista",
    name: "Aeroporto Glauber Rocha",
    stateOrCountry: "BA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "FEC",
    city: "Feira de Santana",
    name: "Aeroporto Governador João Durval Carneiro",
    stateOrCountry: "BA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "LEC",
    city: "Lençóis / Chapada Diamantina",
    name: "Aeroporto Coronel Horácio de Mattos",
    stateOrCountry: "BA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "BRA",
    city: "Barreiras",
    name: "Aeroporto Dom Ricardo Weberberger",
    stateOrCountry: "BA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "TXF",
    city: "Teixeira de Freitas",
    name: "Aeroporto 9 de Maio",
    stateOrCountry: "BA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "FEN",
    city: "Fernando de Noronha",
    name: "Aeroporto Governador Carlos Wilson",
    stateOrCountry: "PE, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "PNZ",
    city: "Petrolina",
    name: "Aeroporto Internacional Senador Nilo Coelho",
    stateOrCountry: "PE, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "JJD",
    city: "Jericoacoara",
    name: "Aeroporto Regional Comandante Ariston Pessoa",
    stateOrCountry: "CE, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "JDO",
    city: "Juazeiro do Norte",
    name: "Aeroporto Regional do Cariri",
    stateOrCountry: "CE, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CPV",
    city: "Campina Grande",
    name: "Aeroporto Presidente João Suassuna",
    stateOrCountry: "PB, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "PHB",
    city: "Parnaíba",
    name: "Aeroporto Internacional Prefeito Dr. João Silva Filho",
    stateOrCountry: "PI, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "IMP",
    city: "Imperatriz",
    name: "Aeroporto Prefeito Renato Moreira",
    stateOrCountry: "MA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "RAO",
    city: "Ribeirão Preto",
    name: "Aeroporto Estadual Dr. Leite Lopes",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "SJP",
    city: "São José do Rio Preto",
    name: "Aeroporto Estadual Prof. Eribelto Manoel Reino",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "PPB",
    city: "Presidente Prudente",
    name: "Aeroporto Estadual Adhemar de Barros",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "JTC",
    city: "Bauru",
    name: "Aeroporto Estadual Moussa Nakhl Tobias",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "MII",
    city: "Marília",
    name: "Aeroporto Estadual Frank Miloye Milenkowichi",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "ARU",
    city: "Araçatuba",
    name: "Aeroporto Estadual Dario Guarita",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "SJK",
    city: "São José dos Campos",
    name: "Aeroporto Internacional Prof. Urbano Ernesto Stumpf",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "UDI",
    city: "Uberlândia",
    name: "Aeroporto Ten. Cel. Aviador César Bombonato",
    stateOrCountry: "MG, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "UBA",
    city: "Uberaba",
    name: "Aeroporto Mário de Almeida Franco",
    stateOrCountry: "MG, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "MOC",
    city: "Montes Claros",
    name: "Aeroporto Mário Ribeiro",
    stateOrCountry: "MG, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "IZA",
    city: "Juiz de Fora",
    name: "Aeroporto Regional da Zona da Mata",
    stateOrCountry: "MG, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "IPN",
    city: "Ipatinga",
    name: "Aeroporto Regional do Vale do Aço",
    stateOrCountry: "MG, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "GVR",
    city: "Governador Valadares",
    name: "Aeroporto Coronel Altino Machado",
    stateOrCountry: "MG, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CFB",
    city: "Cabo Frio",
    name: "Aeroporto Internacional de Cabo Frio",
    stateOrCountry: "RJ, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CAW",
    city: "Campos dos Goytacazes",
    name: "Aeroporto Bartolomeu Lisandro",
    stateOrCountry: "RJ, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "MEA",
    city: "Macaé",
    name: "Aeroporto Joaquim de Azevedo Mancebo",
    stateOrCountry: "RJ, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CLV",
    city: "Caldas Novas",
    name: "Aeroporto Nelson Ribeiro Guimarães",
    stateOrCountry: "GO, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "RVD",
    city: "Rio Verde",
    name: "Aeroporto General Leite de Castro",
    stateOrCountry: "GO, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "OPS",
    city: "Sinop",
    name: "Aeroporto Presidente João Batista Figueiredo",
    stateOrCountry: "MT, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "ROO",
    city: "Rondonópolis",
    name: "Aeroporto Municipal Maestro Marinho Franco",
    stateOrCountry: "MT, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "SMT",
    city: "Sorriso",
    name: "Aeroporto Regional Adolino Bedin",
    stateOrCountry: "MT, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "AFL",
    city: "Alta Floresta",
    name: "Aeroporto Piloto Osvaldo Marques Dias",
    stateOrCountry: "MT, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "BYO",
    city: "Bonito",
    name: "Aeroporto Regional de Bonito",
    stateOrCountry: "MS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "DOU",
    city: "Dourados",
    name: "Aeroporto Regional Francisco de Matos Pereira",
    stateOrCountry: "MS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "TJL",
    city: "Três Lagoas",
    name: "Aeroporto Regional Plínio Alarcon",
    stateOrCountry: "MS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CMG",
    city: "Corumbá",
    name: "Aeroporto Internacional de Corumbá",
    stateOrCountry: "MS, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "STM",
    city: "Santarém",
    name: "Aeroporto Internacional Maestro Wilson Fonseca",
    stateOrCountry: "PA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "MAB",
    city: "Marabá",
    name: "Aeroporto João Correa da Rocha",
    stateOrCountry: "PA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CKS",
    city: "Carajás / Parauapebas",
    name: "Aeroporto de Carajás",
    stateOrCountry: "PA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "ATM",
    city: "Altamira",
    name: "Aeroporto de Altamira",
    stateOrCountry: "PA, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "AUX",
    city: "Araguaína",
    name: "Aeroporto de Araguaína",
    stateOrCountry: "TO, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "JPR",
    city: "Ji-Paraná",
    name: "Aeroporto José Coleto",
    stateOrCountry: "RO, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "OAL",
    city: "Cacoal",
    name: "Aeroporto Capital do Café",
    stateOrCountry: "RO, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "BVH",
    city: "Vilhena",
    name: "Aeroporto Brigadeiro Camarão",
    stateOrCountry: "RO, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "CZS",
    city: "Cruzeiro do Sul",
    name: "Aeroporto Internacional de Cruzeiro do Sul",
    stateOrCountry: "AC, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "TFF",
    city: "Tefé",
    name: "Aeroporto Regional de Tefé",
    stateOrCountry: "AM, Brasil",
    country: "Brasil",
    isInternational: false,
  },
  {
    iata: "PIN",
    city: "Parintins",
    name: "Aeroporto Júlio Belém",
    stateOrCountry: "AM, Brasil",
    country: "Brasil",
    isInternational: false,
  },

  // ===========================================================================
  // EUROPA (PORTUGAL, ESPANHA, REINO UNIDO, FRANÇA, ITÁLIA, ALEMANHA, ETC.)
  // ===========================================================================
  {
    iata: "LIS",
    city: "Lisboa",
    name: "Aeroporto Humberto Delgado",
    stateOrCountry: "Portugal",
    country: "Portugal",
    isInternational: true,
    popularEventHub: "Rock in Rio Lisboa & NOS Alive",
  },
  {
    iata: "OPO",
    city: "Porto",
    name: "Aeroporto Francisco Sá Carneiro",
    stateOrCountry: "Portugal",
    country: "Portugal",
    isInternational: true,
  },
  {
    iata: "FAO",
    city: "Faro (Algarve)",
    name: "Aeroporto Internacional de Faro",
    stateOrCountry: "Portugal",
    country: "Portugal",
    isInternational: true,
  },
  {
    iata: "FNC",
    city: "Funchal (Ilha da Madeira)",
    name: "Aeroporto Internacional da Madeira Cristiano Ronaldo",
    stateOrCountry: "Portugal",
    country: "Portugal",
    isInternational: true,
  },
  {
    iata: "PDL",
    city: "Ponta Delgada (Açores)",
    name: "Aeroporto João Paulo II",
    stateOrCountry: "Portugal",
    country: "Portugal",
    isInternational: true,
  },
  {
    iata: "MAD",
    city: "Madri",
    name: "Aeroporto Adolfo Suárez Madrid-Barajas",
    stateOrCountry: "Espanha",
    country: "Espanha",
    isInternational: true,
    popularEventHub: "Mad Cool Festival & Santiago Bernabéu Shows",
  },
  {
    iata: "BCN",
    city: "Barcelona",
    name: "Aeroporto Josep Tarradellas Barcelona-El Prat",
    stateOrCountry: "Espanha",
    country: "Espanha",
    isInternational: true,
    popularEventHub: "Primavera Sound & Sónar Barcelona",
  },
  {
    iata: "PMI",
    city: "Palma de Mallorca",
    name: "Aeroporto de Palma de Mallorca",
    stateOrCountry: "Espanha",
    country: "Espanha",
    isInternational: true,
  },
  {
    iata: "AGP",
    city: "Málaga",
    name: "Aeroporto de Málaga-Costa del Sol",
    stateOrCountry: "Espanha",
    country: "Espanha",
    isInternational: true,
  },
  {
    iata: "SVQ",
    city: "Sevilha",
    name: "Aeroporto de Sevilha",
    stateOrCountry: "Espanha",
    country: "Espanha",
    isInternational: true,
  },
  {
    iata: "VLC",
    city: "Valência",
    name: "Aeroporto de Valência",
    stateOrCountry: "Espanha",
    country: "Espanha",
    isInternational: true,
  },
  {
    iata: "IBZ",
    city: "Ibiza",
    name: "Aeroporto de Ibiza",
    stateOrCountry: "Espanha",
    country: "Espanha",
    isInternational: true,
  },
  {
    iata: "CDG",
    city: "Paris",
    name: "Aeroporto Charles de Gaulle",
    stateOrCountry: "França",
    country: "França",
    isInternational: true,
    cityGroup: "PAR",
    popularEventHub: "Stade de France & Lollapalooza Paris",
  },
  {
    iata: "ORY",
    city: "Paris",
    name: "Aeroporto de Paris-Orly",
    stateOrCountry: "França",
    country: "França",
    isInternational: true,
    cityGroup: "PAR",
  },
  {
    iata: "NCE",
    city: "Nice",
    name: "Aeroporto de Nice Côte d'Azur",
    stateOrCountry: "França",
    country: "França",
    isInternational: true,
  },
  {
    iata: "LYS",
    city: "Lyon",
    name: "Aeroporto de Lyon-Saint Exupéry",
    stateOrCountry: "França",
    country: "França",
    isInternational: true,
  },
  {
    iata: "LHR",
    city: "Londres",
    name: "Aeroporto Internacional de Heathrow",
    stateOrCountry: "Reino Unido",
    country: "Reino Unido",
    isInternational: true,
    cityGroup: "LON",
    popularEventHub: "Wembley Stadium, Hyde Park BST & Glastonbury",
  },
  {
    iata: "LGW",
    city: "Londres",
    name: "Aeroporto de Londres Gatwick",
    stateOrCountry: "Reino Unido",
    country: "Reino Unido",
    isInternational: true,
    cityGroup: "LON",
  },
  {
    iata: "STN",
    city: "Londres",
    name: "Aeroporto de Londres Stansted",
    stateOrCountry: "Reino Unido",
    country: "Reino Unido",
    isInternational: true,
    cityGroup: "LON",
  },
  {
    iata: "MAN",
    city: "Manchester",
    name: "Manchester Airport",
    stateOrCountry: "Reino Unido",
    country: "Reino Unido",
    isInternational: true,
  },
  {
    iata: "EDI",
    city: "Edimburgo",
    name: "Edinburgh Airport",
    stateOrCountry: "Reino Unido",
    country: "Reino Unido",
    isInternational: true,
  },
  {
    iata: "DUB",
    city: "Dublin",
    name: "Dublin Airport",
    stateOrCountry: "Irlanda",
    country: "Irlanda",
    isInternational: true,
  },
  {
    iata: "FCO",
    city: "Roma",
    name: "Aeroporto Internacional Leonardo da Vinci (Fiumicino)",
    stateOrCountry: "Itália",
    country: "Itália",
    isInternational: true,
    cityGroup: "ROM",
  },
  {
    iata: "CIA",
    city: "Roma",
    name: "Aeroporto de Roma Ciampino",
    stateOrCountry: "Itália",
    country: "Itália",
    isInternational: true,
    cityGroup: "ROM",
  },
  {
    iata: "MXP",
    city: "Milão",
    name: "Aeroporto de Milão-Malpensa",
    stateOrCountry: "Itália",
    country: "Itália",
    isInternational: true,
    cityGroup: "MIL",
  },
  {
    iata: "LIN",
    city: "Milão",
    name: "Aeroporto de Milão-Linate",
    stateOrCountry: "Itália",
    country: "Itália",
    isInternational: true,
    cityGroup: "MIL",
  },
  {
    iata: "VCE",
    city: "Veneza",
    name: "Aeroporto Marco Polo",
    stateOrCountry: "Itália",
    country: "Itália",
    isInternational: true,
  },
  {
    iata: "FLR",
    city: "Florença",
    name: "Aeroporto Peretola",
    stateOrCountry: "Itália",
    country: "Itália",
    isInternational: true,
  },
  {
    iata: "NAP",
    city: "Nápoles",
    name: "Aeroporto Internacional de Nápoles",
    stateOrCountry: "Itália",
    country: "Itália",
    isInternational: true,
  },
  {
    iata: "AMS",
    city: "Amsterdã",
    name: "Amsterdam Airport Schiphol",
    stateOrCountry: "Holanda",
    country: "Holanda",
    isInternational: true,
  },
  {
    iata: "BRU",
    city: "Bruxelas",
    name: "Brussels Airport (Zaventem)",
    stateOrCountry: "Bélgica",
    country: "Bélgica",
    isInternational: true,
    popularEventHub: "Tomorrowland Boom (Bélgica)",
  },
  {
    iata: "FRA",
    city: "Frankfurt",
    name: "Frankfurt Airport",
    stateOrCountry: "Alemanha",
    country: "Alemanha",
    isInternational: true,
  },
  {
    iata: "MUC",
    city: "Munique",
    name: "Munich Airport",
    stateOrCountry: "Alemanha",
    country: "Alemanha",
    isInternational: true,
  },
  {
    iata: "BER",
    city: "Berlim",
    name: "Berlin Brandenburg Airport",
    stateOrCountry: "Alemanha",
    country: "Alemanha",
    isInternational: true,
  },
  {
    iata: "ZRH",
    city: "Zurique",
    name: "Zurich Airport",
    stateOrCountry: "Suíça",
    country: "Suíça",
    isInternational: true,
  },
  {
    iata: "GVA",
    city: "Genebra",
    name: "Geneva Airport",
    stateOrCountry: "Suíça",
    country: "Suíça",
    isInternational: true,
  },
  {
    iata: "VIE",
    city: "Viena",
    name: "Vienna International Airport",
    stateOrCountry: "Áustria",
    country: "Áustria",
    isInternational: true,
  },
  {
    iata: "PRG",
    city: "Praga",
    name: "Václav Havel Airport Prague",
    stateOrCountry: "República Tcheca",
    country: "República Tcheca",
    isInternational: true,
  },
  {
    iata: "BUD",
    city: "Budapeste",
    name: "Budapest Ferenc Liszt International Airport",
    stateOrCountry: "Hungria",
    country: "Hungria",
    isInternational: true,
  },
  {
    iata: "WAW",
    city: "Varsóvia",
    name: "Warsaw Chopin Airport",
    stateOrCountry: "Polônia",
    country: "Polônia",
    isInternational: true,
  },
  {
    iata: "ATH",
    city: "Atenas",
    name: "Athens International Airport",
    stateOrCountry: "Grécia",
    country: "Grécia",
    isInternational: true,
  },
  {
    iata: "JTR",
    city: "Santorini",
    name: "Santorini National Airport",
    stateOrCountry: "Grécia",
    country: "Grécia",
    isInternational: true,
  },
  {
    iata: "JMK",
    city: "Mykonos",
    name: "Mykonos Island National Airport",
    stateOrCountry: "Grécia",
    country: "Grécia",
    isInternational: true,
  },
  {
    iata: "IST",
    city: "Istambul",
    name: "Istanbul Airport",
    stateOrCountry: "Turquia",
    country: "Turquia",
    isInternational: true,
    cityGroup: "IST",
  },
  {
    iata: "SAW",
    city: "Istambul",
    name: "Sabiha Gökçen International Airport",
    stateOrCountry: "Turquia",
    country: "Turquia",
    isInternational: true,
    cityGroup: "IST",
  },
  {
    iata: "CPH",
    city: "Copenhague",
    name: "Copenhagen Airport",
    stateOrCountry: "Dinamarca",
    country: "Dinamarca",
    isInternational: true,
  },
  {
    iata: "ARN",
    city: "Estocolmo",
    name: "Stockholm Arlanda Airport",
    stateOrCountry: "Suécia",
    country: "Suécia",
    isInternational: true,
    cityGroup: "STO",
  },
  {
    iata: "OSL",
    city: "Oslo",
    name: "Oslo Gardermoen Airport",
    stateOrCountry: "Noruega",
    country: "Noruega",
    isInternational: true,
  },
  {
    iata: "HEL",
    city: "Helsinque",
    name: "Helsinki-Vantaa Airport",
    stateOrCountry: "Finlândia",
    country: "Finlândia",
    isInternational: true,
  },

  // ===========================================================================
  // AMÉRICA DO NORTE (EUA, CANADÁ, MÉXICO) & CARIBE
  // ===========================================================================
  {
    iata: "MIA",
    city: "Miami",
    name: "Miami International Airport",
    stateOrCountry: "Flórida, EUA",
    country: "EUA",
    isInternational: true,
    popularEventHub: "Ultra Music Festival, F1 Miami & Hard Rock Stadium",
  },
  {
    iata: "FLL",
    city: "Fort Lauderdale",
    name: "Fort Lauderdale-Hollywood International Airport",
    stateOrCountry: "Flórida, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "MCO",
    city: "Orlando",
    name: "Orlando International Airport",
    stateOrCountry: "Flórida, EUA",
    country: "EUA",
    isInternational: true,
    popularEventHub: "Parques Temáticos & Shows Internacionais",
  },
  {
    iata: "TPA",
    city: "Tampa",
    name: "Tampa International Airport",
    stateOrCountry: "Flórida, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "JFK",
    city: "Nova York",
    name: "John F. Kennedy International Airport",
    stateOrCountry: "NY, EUA",
    country: "EUA",
    isInternational: true,
    cityGroup: "NYC",
    popularEventHub: "Madison Square Garden & Broadway",
  },
  {
    iata: "EWR",
    city: "Nova York (Newark)",
    name: "Newark Liberty International Airport",
    stateOrCountry: "NY/NJ, EUA",
    country: "EUA",
    isInternational: true,
    cityGroup: "NYC",
  },
  {
    iata: "LGA",
    city: "Nova York (LaGuardia)",
    name: "LaGuardia Airport",
    stateOrCountry: "NY, EUA",
    country: "EUA",
    isInternational: true,
    cityGroup: "NYC",
  },
  {
    iata: "BOS",
    city: "Boston",
    name: "Logan International Airport",
    stateOrCountry: "Massachusetts, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "IAD",
    city: "Washington",
    name: "Washington Dulles International Airport",
    stateOrCountry: "DC, EUA",
    country: "EUA",
    isInternational: true,
    cityGroup: "WAS",
  },
  {
    iata: "DCA",
    city: "Washington",
    name: "Ronald Reagan Washington National Airport",
    stateOrCountry: "DC, EUA",
    country: "EUA",
    isInternational: true,
    cityGroup: "WAS",
  },
  {
    iata: "ATL",
    city: "Atlanta",
    name: "Hartsfield-Jackson Atlanta International Airport",
    stateOrCountry: "Geórgia, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "ORD",
    city: "Chicago",
    name: "O'Hare International Airport",
    stateOrCountry: "Illinois, EUA",
    country: "EUA",
    isInternational: true,
    cityGroup: "CHI",
  },
  {
    iata: "MDW",
    city: "Chicago",
    name: "Chicago Midway International Airport",
    stateOrCountry: "Illinois, EUA",
    country: "EUA",
    isInternational: true,
    cityGroup: "CHI",
  },
  {
    iata: "IAH",
    city: "Houston",
    name: "George Bush Intercontinental Airport",
    stateOrCountry: "Texas, EUA",
    country: "EUA",
    isInternational: true,
    cityGroup: "HOU",
  },
  {
    iata: "DFW",
    city: "Dallas",
    name: "Dallas/Fort Worth International Airport",
    stateOrCountry: "Texas, EUA",
    country: "EUA",
    isInternational: true,
    cityGroup: "DFW",
  },
  {
    iata: "AUS",
    city: "Austin",
    name: "Austin-Bergstrom International Airport",
    stateOrCountry: "Texas, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "LAS",
    city: "Las Vegas",
    name: "Harry Reid International Airport",
    stateOrCountry: "Nevada, EUA",
    country: "EUA",
    isInternational: true,
    popularEventHub: "The Sphere Las Vegas, EDC & Residências Musicais",
  },
  {
    iata: "LAX",
    city: "Los Angeles",
    name: "Los Angeles International Airport",
    stateOrCountry: "Califórnia, EUA",
    country: "EUA",
    isInternational: true,
    popularEventHub: "Coachella, SoFi Stadium & Hollywood Bowl",
  },
  {
    iata: "SFO",
    city: "San Francisco",
    name: "San Francisco International Airport",
    stateOrCountry: "Califórnia, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "SAN",
    city: "San Diego",
    name: "San Diego International Airport",
    stateOrCountry: "Califórnia, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "DEN",
    city: "Denver",
    name: "Denver International Airport",
    stateOrCountry: "Colorado, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "SEA",
    city: "Seattle",
    name: "Seattle-Tacoma International Airport",
    stateOrCountry: "Washington, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "PHX",
    city: "Phoenix",
    name: "Phoenix Sky Harbor International Airport",
    stateOrCountry: "Arizona, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "HNL",
    city: "Honolulu (Havaí)",
    name: "Daniel K. Inouye International Airport",
    stateOrCountry: "Havaí, EUA",
    country: "EUA",
    isInternational: true,
  },
  {
    iata: "YYZ",
    city: "Toronto",
    name: "Toronto Pearson International Airport",
    stateOrCountry: "Canadá",
    country: "Canadá",
    isInternational: true,
    cityGroup: "YTO",
  },
  {
    iata: "YUL",
    city: "Montreal",
    name: "Montréal-Pierre Elliott Trudeau International Airport",
    stateOrCountry: "Canadá",
    country: "Canadá",
    isInternational: true,
  },
  {
    iata: "YVR",
    city: "Vancouver",
    name: "Vancouver International Airport",
    stateOrCountry: "Canadá",
    country: "Canadá",
    isInternational: true,
  },
  {
    iata: "MEX",
    city: "Cidade do México",
    name: "Aeropuerto Internacional Benito Juárez",
    stateOrCountry: "México",
    country: "México",
    isInternational: true,
    cityGroup: "MEX",
  },
  {
    iata: "CUN",
    city: "Cancún",
    name: "Aeropuerto Internacional de Cancún",
    stateOrCountry: "México",
    country: "México",
    isInternational: true,
  },
  {
    iata: "GDL",
    city: "Guadalajara",
    name: "Aeropuerto Internacional de Guadalajara",
    stateOrCountry: "México",
    country: "México",
    isInternational: true,
  },
  {
    iata: "PUJ",
    city: "Punta Cana",
    name: "Aeropuerto Internacional de Punta Cana",
    stateOrCountry: "República Dominicana",
    country: "República Dominicana",
    isInternational: true,
  },
  {
    iata: "SDQ",
    city: "Santo Domingo",
    name: "Aeropuerto Internacional de Las Américas",
    stateOrCountry: "República Dominicana",
    country: "República Dominicana",
    isInternational: true,
  },
  {
    iata: "PTY",
    city: "Cidade do Panamá",
    name: "Aeropuerto Internacional de Tocumen",
    stateOrCountry: "Panamá",
    country: "Panamá",
    isInternational: true,
  },
  {
    iata: "SJO",
    city: "San José",
    name: "Aeropuerto Internacional Juan Santamaría",
    stateOrCountry: "Costa Rica",
    country: "Costa Rica",
    isInternational: true,
  },
  {
    iata: "AUA",
    city: "Aruba",
    name: "Queen Beatrix International Airport",
    stateOrCountry: "Aruba",
    country: "Aruba",
    isInternational: true,
  },
  {
    iata: "CUR",
    city: "Curaçao",
    name: "Hato International Airport",
    stateOrCountry: "Curaçao",
    country: "Curaçao",
    isInternational: true,
  },
  {
    iata: "SXM",
    city: "St. Maarten",
    name: "Princess Juliana International Airport",
    stateOrCountry: "St. Maarten",
    country: "St. Maarten",
    isInternational: true,
  },
  {
    iata: "HAV",
    city: "Havana",
    name: "Aeropuerto Internacional José Martí",
    stateOrCountry: "Cuba",
    country: "Cuba",
    isInternational: true,
  },
  {
    iata: "NAS",
    city: "Nassau",
    name: "Lynden Pindling International Airport",
    stateOrCountry: "Bahamas",
    country: "Bahamas",
    isInternational: true,
  },
  {
    iata: "MBJ",
    city: "Montego Bay",
    name: "Sangster International Airport",
    stateOrCountry: "Jamaica",
    country: "Jamaica",
    isInternational: true,
  },

  // ===========================================================================
  // AMÉRICA DO SUL
  // ===========================================================================
  {
    iata: "EZE",
    city: "Buenos Aires",
    name: "Aeroporto Internacional Ministro Pistarini (Ezeiza)",
    stateOrCountry: "Argentina",
    country: "Argentina",
    isInternational: true,
    cityGroup: "BUE",
    popularEventHub: "Lollapalooza Argentina & Estádio Monumental",
  },
  {
    iata: "AEP",
    city: "Buenos Aires",
    name: "Aeroparque Jorge Newbery",
    stateOrCountry: "Argentina",
    country: "Argentina",
    isInternational: true,
    cityGroup: "BUE",
  },
  {
    iata: "BRC",
    city: "Bariloche",
    name: "Aeroporto Internacional Teniente Luis Candelaria",
    stateOrCountry: "Argentina",
    country: "Argentina",
    isInternational: true,
  },
  {
    iata: "MDZ",
    city: "Mendoza",
    name: "Aeroporto Internacional El Plumerillo",
    stateOrCountry: "Argentina",
    country: "Argentina",
    isInternational: true,
  },
  {
    iata: "COR",
    city: "Córdoba",
    name: "Aeroporto Internacional Ingeniero Ambrosio Taravella",
    stateOrCountry: "Argentina",
    country: "Argentina",
    isInternational: true,
  },
  {
    iata: "USH",
    city: "Ushuaia",
    name: "Aeroporto Internacional Malvinas Argentinas",
    stateOrCountry: "Argentina",
    country: "Argentina",
    isInternational: true,
  },
  {
    iata: "FTE",
    city: "El Calafate",
    name: "Aeroporto Internacional Comandante Armando Tola",
    stateOrCountry: "Argentina",
    country: "Argentina",
    isInternational: true,
  },
  {
    iata: "SCL",
    city: "Santiago",
    name: "Aeroporto Internacional Arturo Merino Benítez",
    stateOrCountry: "Chile",
    country: "Chile",
    isInternational: true,
    popularEventHub: "Lollapalooza Chile & Viña del Mar",
  },
  {
    iata: "CJC",
    city: "Calama (Atacama)",
    name: "Aeroporto El Loa",
    stateOrCountry: "Chile",
    country: "Chile",
    isInternational: true,
  },
  {
    iata: "MVD",
    city: "Montevidéu",
    name: "Aeroporto Internacional de Carrasco",
    stateOrCountry: "Uruguai",
    country: "Uruguai",
    isInternational: true,
  },
  {
    iata: "PDP",
    city: "Punta del Este",
    name: "Aeroporto Internacional de Laguna del Sauce",
    stateOrCountry: "Uruguai",
    country: "Uruguai",
    isInternational: true,
  },
  {
    iata: "ASU",
    city: "Assunção",
    name: "Aeroporto Internacional Silvio Pettirossi",
    stateOrCountry: "Paraguai",
    country: "Paraguai",
    isInternational: true,
  },
  {
    iata: "LIM",
    city: "Lima",
    name: "Aeroporto Internacional Jorge Chávez",
    stateOrCountry: "Peru",
    country: "Peru",
    isInternational: true,
  },
  {
    iata: "CUZ",
    city: "Cusco (Machu Picchu)",
    name: "Aeroporto Internacional Alejandro Velasco Astete",
    stateOrCountry: "Peru",
    country: "Peru",
    isInternational: true,
  },
  {
    iata: "BOG",
    city: "Bogotá",
    name: "Aeroporto Internacional El Dorado",
    stateOrCountry: "Colômbia",
    country: "Colômbia",
    isInternational: true,
  },
  {
    iata: "MDE",
    city: "Medellín",
    name: "Aeroporto Internacional José María Córdova",
    stateOrCountry: "Colômbia",
    country: "Colômbia",
    isInternational: true,
  },
  {
    iata: "CTG",
    city: "Cartagena",
    name: "Aeroporto Internacional Rafael Núñez",
    stateOrCountry: "Colômbia",
    country: "Colômbia",
    isInternational: true,
  },
  {
    iata: "ADZ",
    city: "San Andrés",
    name: "Aeroporto Internacional Gustavo Rojas Pinilla",
    stateOrCountry: "Colômbia",
    country: "Colômbia",
    isInternational: true,
  },
  {
    iata: "UIO",
    city: "Quito",
    name: "Aeroporto Internacional Mariscal Sucre",
    stateOrCountry: "Equador",
    country: "Equador",
    isInternational: true,
  },
  {
    iata: "GYE",
    city: "Guayaquil",
    name: "Aeroporto Internacional José Joaquín de Olmedo",
    stateOrCountry: "Equador",
    country: "Equador",
    isInternational: true,
  },
  {
    iata: "VVI",
    city: "Santa Cruz de la Sierra",
    name: "Aeroporto Internacional Viru Viru",
    stateOrCountry: "Bolívia",
    country: "Bolívia",
    isInternational: true,
  },
  {
    iata: "LPB",
    city: "La Paz",
    name: "Aeroporto Internacional El Alto",
    stateOrCountry: "Bolívia",
    country: "Bolívia",
    isInternational: true,
  },

  // ===========================================================================
  // ORIENTE MÉDIO, ÁFRICA, ÁSIA & OCEANIA
  // ===========================================================================
  {
    iata: "DXB",
    city: "Dubai",
    name: "Dubai International Airport",
    stateOrCountry: "Emirados Árabes",
    country: "Emirados Árabes",
    isInternational: true,
  },
  {
    iata: "AUH",
    city: "Abu Dhabi",
    name: "Zayed International Airport",
    stateOrCountry: "Emirados Árabes",
    country: "Emirados Árabes",
    isInternational: true,
  },
  {
    iata: "DOH",
    city: "Doha",
    name: "Hamad International Airport",
    stateOrCountry: "Catar",
    country: "Catar",
    isInternational: true,
  },
  {
    iata: "TLV",
    city: "Tel Aviv",
    name: "Ben Gurion Airport",
    stateOrCountry: "Israel",
    country: "Israel",
    isInternational: true,
  },
  {
    iata: "JNB",
    city: "Joanesburgo",
    name: "O. R. Tambo International Airport",
    stateOrCountry: "África do Sul",
    country: "África do Sul",
    isInternational: true,
  },
  {
    iata: "CPT",
    city: "Cidade do Cabo",
    name: "Cape Town International Airport",
    stateOrCountry: "África do Sul",
    country: "África do Sul",
    isInternational: true,
  },
  {
    iata: "CMN",
    city: "Casablanca",
    name: "Mohammed V International Airport",
    stateOrCountry: "Marrocos",
    country: "Marrocos",
    isInternational: true,
  },
  {
    iata: "RAK",
    city: "Marrakech",
    name: "Marrakesh Menara Airport",
    stateOrCountry: "Marrocos",
    country: "Marrocos",
    isInternational: true,
  },
  {
    iata: "CAI",
    city: "Cairo",
    name: "Cairo International Airport",
    stateOrCountry: "Egito",
    country: "Egito",
    isInternational: true,
  },
  {
    iata: "ADD",
    city: "Adis Abeba",
    name: "Bole International Airport",
    stateOrCountry: "Etiópia",
    country: "Etiópia",
    isInternational: true,
  },
  {
    iata: "HND",
    city: "Tóquio",
    name: "Tokyo Haneda Airport",
    stateOrCountry: "Japão",
    country: "Japão",
    isInternational: true,
    cityGroup: "TYO",
  },
  {
    iata: "NRT",
    city: "Tóquio",
    name: "Narita International Airport",
    stateOrCountry: "Japão",
    country: "Japão",
    isInternational: true,
    cityGroup: "TYO",
  },
  {
    iata: "KIX",
    city: "Osaka",
    name: "Kansai International Airport",
    stateOrCountry: "Japão",
    country: "Japão",
    isInternational: true,
    cityGroup: "OSA",
  },
  {
    iata: "ICN",
    city: "Seul",
    name: "Incheon International Airport",
    stateOrCountry: "Coreia do Sul",
    country: "Coreia do Sul",
    isInternational: true,
    cityGroup: "SEL",
  },
  {
    iata: "SIN",
    city: "Singapura",
    name: "Singapore Changi Airport",
    stateOrCountry: "Singapura",
    country: "Singapura",
    isInternational: true,
  },
  {
    iata: "BKK",
    city: "Bangkok",
    name: "Suvarnabhumi Airport",
    stateOrCountry: "Tailândia",
    country: "Tailândia",
    isInternational: true,
  },
  {
    iata: "DPS",
    city: "Bali (Denpasar)",
    name: "Ngurah Rai International Airport",
    stateOrCountry: "Indonésia",
    country: "Indonésia",
    isInternational: true,
  },
  {
    iata: "HKG",
    city: "Hong Kong",
    name: "Hong Kong International Airport",
    stateOrCountry: "Hong Kong",
    country: "Hong Kong",
    isInternational: true,
  },
  {
    iata: "PVG",
    city: "Xangai",
    name: "Shanghai Pudong International Airport",
    stateOrCountry: "China",
    country: "China",
    isInternational: true,
    cityGroup: "SHA",
  },
  {
    iata: "PEK",
    city: "Pequim",
    name: "Beijing Capital International Airport",
    stateOrCountry: "China",
    country: "China",
    isInternational: true,
    cityGroup: "BJS",
  },
  {
    iata: "MLE",
    city: "Malé (Maldivas)",
    name: "Velana International Airport",
    stateOrCountry: "Maldivas",
    country: "Maldivas",
    isInternational: true,
  },
  {
    iata: "SYD",
    city: "Sydney",
    name: "Sydney Kingsford Smith Airport",
    stateOrCountry: "Austrália",
    country: "Austrália",
    isInternational: true,
  },
  {
    iata: "MEL",
    city: "Melbourne",
    name: "Melbourne Airport",
    stateOrCountry: "Austrália",
    country: "Austrália",
    isInternational: true,
  },
  {
    iata: "AKL",
    city: "Auckland",
    name: "Auckland Airport",
    stateOrCountry: "Nova Zelândia",
    country: "Nova Zelândia",
    isInternational: true,
  },
];

export const METRO_CITY_GROUPS: Airport[] = [
  {
    iata: "SAO",
    city: "São Paulo",
    name: "Todos os aeroportos (Guarulhos, Congonhas e Viracopos)",
    stateOrCountry: "SP, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "SAO",
    isMetroGroup: true,
    memberIatas: ["GRU", "CGH", "VCP"],
  },
  {
    iata: "RIO",
    city: "Rio de Janeiro",
    name: "Todos os aeroportos (Galeão e Santos Dumont)",
    stateOrCountry: "RJ, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "RIO",
    isMetroGroup: true,
    memberIatas: ["GIG", "SDU"],
  },
  {
    iata: "BHZ",
    city: "Belo Horizonte",
    name: "Todos os aeroportos (Confins e Pampulha)",
    stateOrCountry: "MG, Brasil",
    country: "Brasil",
    isInternational: false,
    cityGroup: "BHZ",
    isMetroGroup: true,
    memberIatas: ["CNF", "PLU"],
  },
  {
    iata: "BUE",
    city: "Buenos Aires",
    name: "Todos os aeroportos (Ezeiza e Aeroparque)",
    stateOrCountry: "Argentina",
    country: "Argentina",
    isInternational: true,
    cityGroup: "BUE",
    isMetroGroup: true,
    memberIatas: ["EZE", "AEP"],
  },
  {
    iata: "NYC",
    city: "Nova York",
    name: "Todos os aeroportos (JFK, Newark e LaGuardia)",
    stateOrCountry: "NY, Estados Unidos",
    country: "Estados Unidos",
    isInternational: true,
    cityGroup: "NYC",
    isMetroGroup: true,
    memberIatas: ["JFK", "EWR", "LGA"],
  },
  {
    iata: "LON",
    city: "Londres",
    name: "Todos os aeroportos (Heathrow, Gatwick e Stansted)",
    stateOrCountry: "Reino Unido",
    country: "Reino Unido",
    isInternational: true,
    cityGroup: "LON",
    isMetroGroup: true,
    memberIatas: ["LHR", "LGW", "STN", "LCY", "LTN"],
  },
  {
    iata: "PAR",
    city: "Paris",
    name: "Todos os aeroportos (Charles de Gaulle e Orly)",
    stateOrCountry: "França",
    country: "França",
    isInternational: true,
    cityGroup: "PAR",
    isMetroGroup: true,
    memberIatas: ["CDG", "ORY"],
  },
  {
    iata: "ROM",
    city: "Roma",
    name: "Todos os aeroportos (Fiumicino e Ciampino)",
    stateOrCountry: "Itália",
    country: "Itália",
    isInternational: true,
    cityGroup: "ROM",
    isMetroGroup: true,
    memberIatas: ["FCO", "CIA"],
  },
  {
    iata: "MIL",
    city: "Milão",
    name: "Todos os aeroportos (Malpensa, Linate e Bergamo)",
    stateOrCountry: "Itália",
    country: "Itália",
    isInternational: true,
    cityGroup: "MIL",
    isMetroGroup: true,
    memberIatas: ["MXP", "LIN", "BGY"],
  },
  {
    iata: "TYO",
    city: "Tóquio",
    name: "Todos os aeroportos (Haneda e Narita)",
    stateOrCountry: "Japão",
    country: "Japão",
    isInternational: true,
    cityGroup: "TYO",
    isMetroGroup: true,
    memberIatas: ["HND", "NRT"],
  },
  {
    iata: "WAS",
    city: "Washington",
    name: "Todos os aeroportos (Dulles, Reagan e Baltimore)",
    stateOrCountry: "DC, Estados Unidos",
    country: "Estados Unidos",
    isInternational: true,
    cityGroup: "WAS",
    isMetroGroup: true,
    memberIatas: ["IAD", "DCA", "BWI"],
  },
  {
    iata: "CHI",
    city: "Chicago",
    name: "Todos os aeroportos (O'Hare e Midway)",
    stateOrCountry: "IL, Estados Unidos",
    country: "Estados Unidos",
    isInternational: true,
    cityGroup: "CHI",
    isMetroGroup: true,
    memberIatas: ["ORD", "MDW"],
  },
  {
    iata: "IST",
    city: "Istambul",
    name: "Todos os aeroportos (Istanbul Airport e Sabiha Gökçen)",
    stateOrCountry: "Turquia",
    country: "Turquia",
    isInternational: true,
    cityGroup: "IST",
    isMetroGroup: true,
    memberIatas: ["IST", "SAW"],
  },
  {
    iata: "YTO",
    city: "Toronto",
    name: "Todos os aeroportos (Pearson e Billy Bishop)",
    stateOrCountry: "ON, Canadá",
    country: "Canadá",
    isInternational: true,
    cityGroup: "YTO",
    isMetroGroup: true,
    memberIatas: ["YYZ", "YTZ"],
  },
  {
    iata: "SEL",
    city: "Seul",
    name: "Todos os aeroportos (Incheon e Gimpo)",
    stateOrCountry: "Coreia do Sul",
    country: "Coreia do Sul",
    isInternational: true,
    cityGroup: "SEL",
    isMetroGroup: true,
    memberIatas: ["ICN", "GMP"],
  },
  {
    iata: "OSA",
    city: "Osaka",
    name: "Todos os aeroportos (Kansai e Itami)",
    stateOrCountry: "Japão",
    country: "Japão",
    isInternational: true,
    cityGroup: "OSA",
    isMetroGroup: true,
    memberIatas: ["KIX", "ITM"],
  },
  {
    iata: "HOU",
    city: "Houston",
    name: "Todos os aeroportos (Bush Intercontinental e Hobby)",
    stateOrCountry: "TX, Estados Unidos",
    country: "Estados Unidos",
    isInternational: true,
    cityGroup: "HOU",
    isMetroGroup: true,
    memberIatas: ["IAH", "HOU"],
  },
  {
    iata: "DFW",
    city: "Dallas",
    name: "Todos os aeroportos (DFW e Love Field)",
    stateOrCountry: "TX, Estados Unidos",
    country: "Estados Unidos",
    isInternational: true,
    cityGroup: "DFW",
    isMetroGroup: true,
    memberIatas: ["DFW", "DAL"],
  },
  {
    iata: "MEX",
    city: "Cidade do México",
    name: "Todos os aeroportos (Benito Juárez e Felipe Ángeles)",
    stateOrCountry: "México",
    country: "México",
    isInternational: true,
    cityGroup: "MEX",
    isMetroGroup: true,
    memberIatas: ["MEX", "NLU"],
  },
];

/**
 * Destinos turísticos, regiões, eventos e apelidos populares mapeados para o(s) aeroporto(s)
 * mais próximos — igual aos buscadores de grandes Cias Aéreas e OTAs.
 */
export const AIRPORT_TOURIST_ALIASES: Record<string, string[]> = {
  SAO: ["Sampa", "SP", "The Town", "Lollapalooza", "Allianz Parque", "Interlagos", "MorumBIS", "Campos do Jordão", "Aparecida", "Guarujá", "Santos", "Ilhabela", "Ubatuba", "Maresias", "Monte Verde"],
  GRU: ["Cumbica", "Sampa", "SP", "The Town", "Lollapalooza", "Allianz Parque", "Interlagos", "Aparecida", "Monte Verde", "Campos do Jordão", "Guarujá", "Santos", "Ilhabela", "Ubatuba", "Maresias"],
  CGH: ["Sampa", "SP", "Vila Congonhas", "Allianz Parque", "Guarujá", "Santos"],
  VCP: ["Campinas", "Interior SP", "Hopi Hari", "Brotas", "Holambra", "Águas de Lindóia", "Serra Negra"],
  RAO: ["Barretos", "Festa do Peão de Barretos", "Franca"],
  SJP: ["Olímpia", "Thermas dos Laranjais", "Barretos"],
  SJK: ["Aparecida", "Campos do Jordão", "Ilhabela", "Ubatuba", "São Sebastião"],
  RIO: ["RJ", "Rock in Rio", "Copacabana", "Ipanema", "Barra da Tijuca", "Búzios", "Angra dos Reis", "Paraty"],
  GIG: ["Tom Jobim", "RJ", "Rock in Rio", "Búzios", "Arraial do Cabo"],
  SDU: ["Centro Rio", "RJ", "Copacabana", "Ipanema"],
  CFB: ["Búzios", "Arraial do Cabo", "Região dos Lagos"],
  BHZ: ["BH", "Minas Gerais", "Ouro Preto", "Inhotim", "Tiradentes", "Capitólio"],
  CNF: ["BH", "Minas Gerais", "Ouro Preto", "Inhotim", "Tiradentes", "Capitólio"],
  POA: ["Gramado", "Canela", "Serra Gaúcha", "Bento Gonçalves", "Vale dos Vinhedos", "Rio Grande do Sul"],
  CXJ: ["Gramado", "Canela", "Serra Gaúcha", "Bento Gonçalves", "Vale dos Vinhedos"],
  NVT: ["Balneário Camboriú", "Beto Carrero", "Penha", "Itajaí", "Blumenau", "Oktoberfest", "Bombinhas", "Itapema", "Pomerode"],
  FLN: ["Floripa", "Jurerê", "Ilha da Magia", "Santa Catarina", "Praia do Rosa", "Guarda do Embaú"],
  REC: ["Porto de Galinhas", "Maragogi", "Praia dos Carneiros", "Olinda", "Pernambuco"],
  MCZ: ["Maragogi", "São Miguel dos Milagres", "Praia do Francês", "Alagoas", "Japaratinga"],
  SSA: ["Praia do Forte", "Morro de São Paulo", "Costa do Sauípe", "Imbassaí", "Bahia", "Carnaval Salvador"],
  BPS: ["Trancoso", "Arraial d'Ajuda", "Caraíva", "Sul da Bahia"],
  IOS: ["Itacaré", "Península de Maraú", "Barra Grande", "Comandatuba"],
  LEC: ["Chapada Diamantina", "Lençóis", "Vale do Capão"],
  FOR: ["Cumbuco", "Beach Park", "Aquiraz", "Canoa Quebrada", "Ceará"],
  JJD: ["Jericoacoara", "Jeri", "Preá", "Ceará"],
  NAT: ["Pipa", "Praia da Pipa", "São Miguel do Gostoso", "Genipabu", "Rio Grande do Norte"],
  JPA: ["Paraíba", "Tambaba", "Conde"],
  SLZ: ["Lençóis Maranhenses", "Barreirinhas", "Atins", "Maranhão"],
  PHB: ["Delta do Parnaíba", "Barra Grande PI", "Rota das Emoções"],
  PMW: ["Jalapão", "Tocantins"],
  BSB: ["Chapada dos Veadeiros", "Alto Paraíso", "Pirenópolis", "Distrito Federal"],
  GYN: ["Caldas Novas", "Pirenópolis", "Goiás"],
  CLV: ["Caldas Novas", "Rio Quente", "Hot Park"],
  BYO: ["Bonito", "Pantanal", "Mato Grosso do Sul"],
  CGR: ["Bonito", "Pantanal"],
  CGB: ["Chapada dos Guimarães", "Pantanal Norte", "Nobres"],
  IGU: ["Cataratas do Iguaçu", "Foz", "Paraguai", "Ciudad del Este", "Puerto Iguazú"],
  FEN: ["Noronha", "Fernando de Noronha"],
  STM: ["Alter do Chão", "Caribe Amazônico", "Pará"],
  MAO: ["Amazônia", "Floresta Amazônica", "Amazonas"],
  MCO: ["Disney", "Walt Disney World", "Universal", "Magic Kingdom", "Kissimmee", "Flórida"],
  MIA: ["Miami Beach", "Fort Lauderdale", "Key West", "Flórida", "EUA"],
  NYC: ["New York", "Manhattan", "Times Square", "Brooklyn", "EUA"],
  JFK: ["New York", "Manhattan", "Times Square"],
  LIS: ["Portugal", "Europa", "Rock in Rio Lisboa", "Sintra", "Cascais", "Fátima", "Óbidos", "Nazaré"],
  OPO: ["Portugal", "Douro", "Europa"],
  FAO: ["Algarve", "Sul de Portugal"],
  MAD: ["Espanha", "Europa", "Santiago Bernabéu"],
  BCN: ["Espanha", "Catalunha", "Europa"],
  PAR: ["Torre Eiffel", "Disneyland Paris", "França", "Europa"],
  CDG: ["Torre Eiffel", "França", "Europa"],
  LON: ["Inglaterra", "Reino Unido", "Europa", "Wembley"],
  LHR: ["Inglaterra", "Reino Unido", "Europa"],
  ROM: ["Vaticano", "Coliseu", "Itália", "Europa"],
  FLR: ["Toscana", "Itália", "Pisa", "Siena"],
  NAP: ["Costa Amalfitana", "Positano", "Sorrento", "Capri", "Pompeia"],
  ATH: ["Santorini", "Mykonos", "Grécia"],
  CUN: ["Riviera Maya", "Playa del Carmen", "Tulum", "Caribe", "México"],
  PUJ: ["Caribe", "República Dominicana"],
  AUA: ["Caribe", "Aruba"],
  CUR: ["Caribe", "Curaçao"],
  ADZ: ["San Andrés", "Caribe Colombiano"],
  BRC: ["Patagônia", "Neve", "Esqui", "Argentina"],
  USH: ["Patagônia", "Fim do Mundo", "Tierra del Fuego"],
  SCL: ["Valle Nevado", "Neve", "Andes", "Chile", "Atacama"],
  CJC: ["Deserto do Atacama", "San Pedro de Atacama"],
  CUZ: ["Machu Picchu", "Vale Sagrado", "Peru"],
  MVD: ["Punta del Este", "Colonia del Sacramento", "Uruguai"],
  PDP: ["Punta del Este", "Uruguai"],
  DXB: ["Emirados", "Oriente Médio", "Burj Khalifa"],
  MLE: ["Maldivas", "Ilhas Maldivas"],
  TYO: ["Tokyo", "Japão", "Ásia"],
};

export function normalizeAirportText(value?: string | null): string {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function getAirportAliases(iata?: string | null): string[] {
  const code = String(iata || "").trim().toUpperCase();
  return code ? AIRPORT_TOURIST_ALIASES[code] || [] : [];
}

export function findAirportByIata(iata?: string | null): Airport | null {
  const code = String(iata || "").trim().toUpperCase();
  if (!code) return null;
  const individual = AIRPORTS.find((a) => a.iata === code);
  if (individual) return individual;
  return METRO_CITY_GROUPS.find((m) => m.iata === code) || null;
}

/**
 * Retorna a chave canônica da cidade/região metropolitana de um aeroporto ou código de cidade.
 * Ex.: SAO, GRU, CGH e VCP retornam "metro:SAO"; RIO, GIG e SDU retornam "metro:RIO".
 */
export function getAirportCityKey(iataOrAirport?: string | Airport | null): string {
  if (!iataOrAirport) return "";
  if (typeof iataOrAirport === "string") {
    const raw = iataOrAirport.trim().toUpperCase();
    if (!raw) return "";
    const metro = METRO_CITY_GROUPS.find(
      (m) => m.iata === raw || (m.memberIatas && m.memberIatas.includes(raw))
    );
    if (metro) return `metro:${metro.cityGroup || metro.iata}`;
    const airport = AIRPORTS.find((a) => a.iata === raw);
    if (!airport) return `iata:${raw}`;
    if (airport.cityGroup) return `metro:${airport.cityGroup.toUpperCase()}`;
    return `city:${normalizeAirportText(airport.city)}|${normalizeAirportText(airport.country)}`;
  }
  const airport = iataOrAirport;
  if (airport.cityGroup) {
    return `metro:${airport.cityGroup.toUpperCase()}`;
  }
  const metro = METRO_CITY_GROUPS.find(
    (m) => m.iata === airport.iata || (m.memberIatas && m.memberIatas.includes(airport.iata))
  );
  if (metro) {
    return `metro:${metro.cityGroup || metro.iata}`;
  }
  return `city:${normalizeAirportText(airport.city)}|${normalizeAirportText(airport.country)}`;
}

/**
 * Verifica se dois aeroportos (ou códigos de cidade como SAO/RIO) pertencem à mesma cidade
 * (ex.: SAO e GRU, GRU e CGH, RIO e SDU, GIG e SDU, EZE e AEP, NYC e EWR).
 */
export function isSameCityAirports(
  iataA?: string | null,
  iataB?: string | null
): boolean {
  const codeA = String(iataA || "").trim().toUpperCase();
  const codeB = String(iataB || "").trim().toUpperCase();
  if (!codeA || !codeB) return false;
  if (codeA === codeB) return true;
  const keyA = getAirportCityKey(codeA);
  const keyB = getAirportCityKey(codeB);
  return Boolean(keyA && keyB && keyA === keyB);
}

/**
 * Busca aeroportos e grupos metropolitanos ("Todos os aeroportos") sem diferenciar acentos/maiúsculas,
 * aceitando código IATA, nome da cidade, nome do aeroporto, estado, país e destinos turísticos
 * (ex.: "Gramado", "Disney", "Beto Carrero", "Búzios"), excluindo automaticamente a mesma cidade
 * do campo oposto e agrupando em árvore (Cidade -> Aeroportos da cidade).
 */
export function searchAirports(
  query: string,
  options?: {
    excludeSameCityAsIata?: string | null;
    limit?: number;
    includeMetroGroups?: boolean;
  }
): Airport[] {
  const excludeIata = options?.excludeSameCityAsIata || "";
  const limit = options?.limit ?? 40;
  const includeMetroGroups = options?.includeMetroGroups !== false;

  const baseAirports = excludeIata
    ? AIRPORTS.filter((a) => !isSameCityAirports(a.iata, excludeIata))
    : AIRPORTS;

  const baseMetros = includeMetroGroups
    ? excludeIata
      ? METRO_CITY_GROUPS.filter((m) => !isSameCityAirports(m.iata, excludeIata))
      : METRO_CITY_GROUPS
    : [];

  const q = normalizeAirportText(query);
  if (!q) {
    // Sem digitação: destaca primeiro os grandes centros (SAO, RIO, BSB, CNF, POA, FLN, REC, SSA, FOR, LIS, MIA...)
    const ordered: Airport[] = [];
    const seen = new Set<string>();
    const featuredMetros = ["SAO", "RIO", "BHZ"];
    for (const code of featuredMetros) {
      const m = baseMetros.find((x) => x.iata === code);
      if (m) {
        ordered.push(m);
        seen.add(`M:${m.iata}`);
        for (const member of m.memberIatas || []) {
          const ap = baseAirports.find((x) => x.iata === member);
          if (ap && !seen.has(`A:${ap.iata}`)) {
            ordered.push(ap);
            seen.add(`A:${ap.iata}`);
          }
        }
      }
    }
    for (const ap of baseAirports) {
      if (!seen.has(`A:${ap.iata}`)) {
        ordered.push(ap);
        seen.add(`A:${ap.iata}`);
      }
      if (ordered.length >= limit) break;
    }
    return ordered.slice(0, limit);
  }

  const scored: Array<{ airport: Airport; score: number }> = [];
  const allCandidates = [...baseMetros, ...baseAirports];

  for (const a of allCandidates) {
    const iataNorm = a.iata.toLowerCase();
    const cityNorm = normalizeAirportText(a.city);
    const nameNorm = normalizeAirportText(a.name);
    const stateNorm = normalizeAirportText(a.stateOrCountry);
    const countryNorm = normalizeAirportText(a.country);
    const groupNorm = normalizeAirportText(a.cityGroup || "");
    const aliases = getAirportAliases(a.iata);

    let score = 0;
    let matchedAlias: string | undefined;

    if (iataNorm === q) score = a.isMetroGroup ? 105 : 100;
    else if (iataNorm.startsWith(q)) score = a.isMetroGroup ? 94 : 90;
    else if (cityNorm === q) score = a.isMetroGroup ? 98 : 88;
    else if (cityNorm.startsWith(q)) score = a.isMetroGroup ? 86 : 80;
    else if (cityNorm.includes(q)) score = a.isMetroGroup ? 70 : 65;
    else if (groupNorm && groupNorm === q) score = a.isMetroGroup ? 95 : 62;
    else {
      const aliasHit = aliases.find((al) => {
        const alNorm = normalizeAirportText(al);
        return alNorm === q || alNorm.startsWith(q);
      });
      if (aliasHit) {
        score = normalizeAirportText(aliasHit) === q ? 82 : 74;
        matchedAlias = aliasHit;
      } else if (nameNorm.includes(q)) {
        score = 52;
      } else if (stateNorm.includes(q) || countryNorm.includes(q)) {
        score = a.isMetroGroup ? 36 : 32;
      }
    }

    if (score > 0) {
      scored.push({
        airport: matchedAlias ? { ...a, matchedAlias } : a,
        score,
      });
    }
  }

  scored.sort((x, y) => y.score - x.score);

  // Organização em árvore: quando um grupo metropolitano entra no resultado, garante seus aeroportos logo abaixo dele
  const finalList: Airport[] = [];
  const addedKeys = new Set<string>();
  const pushUnique = (item: Airport) => {
    const key = `${item.isMetroGroup ? "M" : "A"}:${item.iata}`;
    if (addedKeys.has(key)) return;
    addedKeys.add(key);
    finalList.push(item);
  };

  for (const entry of scored) {
    if (finalList.length >= limit) break;
    pushUnique(entry.airport);
    if (entry.airport.isMetroGroup && entry.airport.memberIatas?.length) {
      for (const memberCode of entry.airport.memberIatas) {
        if (finalList.length >= limit) break;
        const memberAp = baseAirports.find((x) => x.iata === memberCode);
        if (memberAp) {
          pushUnique(
            entry.airport.matchedAlias
              ? { ...memberAp, matchedAlias: entry.airport.matchedAlias }
              : memberAp
          );
        }
      }
    }
  }

  return finalList.slice(0, limit);
}

/**
 * Apelidos genéricos de estado, país, continente ou apelido do próprio aeroporto que NÃO devem
 * sobrescrever a cidade-base do aeroporto na busca de hotéis. Qualquer outro destino específico
 * digitado/selecionado pelo cliente (ex.: Gramado, Barretos, Machu Picchu, Búzios, Allianz Parque,
 * Disney, Beto Carrero, Porto de Galinhas, Fátima, Positano) É preservado para sugerir hotéis lá!
 */
const GENERIC_REGION_OR_AIRPORT_NICKNAMES = new Set([
  "sp",
  "sampa",
  "cumbica",
  "vila congonhas",
  "interior sp",
  "rj",
  "tom jobim",
  "centro rio",
  "bh",
  "minas gerais",
  "rio grande do sul",
  "floripa",
  "ilha da magia",
  "santa catarina",
  "pernambuco",
  "alagoas",
  "bahia",
  "sul da bahia",
  "ceara",
  "rio grande do norte",
  "paraiba",
  "maranhao",
  "tocantins",
  "distrito federal",
  "goias",
  "mato grosso do sul",
  "para",
  "amazonas",
  "brasil",
  "florida",
  "eua",
  "estados unidos",
  "new york",
  "portugal",
  "sul de portugal",
  "espanha",
  "catalunha",
  "franca",
  "inglaterra",
  "reino unido",
  "italia",
  "grecia",
  "europa",
  "caribe",
  "caribe colombiano",
  "republica dominicana",
  "mexico",
  "argentina",
  "chile",
  "peru",
  "uruguai",
  "paraguai",
  "emirados",
  "oriente medio",
  "tokyo",
  "japao",
  "asia",
  "neve",
  "esqui",
  "fim do mundo",
]);

/**
 * Remove observações entre parênteses do nome da cidade do aeroporto (ex.: "Cusco (Machu Picchu)" -> "Cusco")
 * para exibição limpa e busca precisa de hospedagem quando o cliente buscou a própria cidade do aeroporto.
 */
export function cleanAirportCityNameForHotel(city?: string | null): string {
  return String(city || "")
    .replace(/\s*\([^)]*\)/g, "")
    .split("/")[0]
    .trim();
}

/**
 * Descobre o destino real que o cliente/atendente procurou ao selecionar um aeroporto:
 * - Se digitou/selecionou um destino específico diferente da cidade do aeroporto (ex.: "Gramado" -> POA,
 *   "Barretos" -> RAO, "Machu Picchu" -> CUZ, "Búzios" -> GIG, "Porto de Galinhas" -> REC,
 *   "Allianz Parque" -> GRU, "Disney" -> MCO), retorna esse destino exato para sugerir hotéis lá!
 * - Se buscou direto a cidade do aeroporto ou código IATA (ex.: "Cusco", "CUZ", "Porto Alegre", "POA"),
 *   retorna "" para usar a cidade-base do aeroporto.
 */
export function resolveHotelTownHintFromAirportSelection(
  airport?: Airport | null,
  typedQuery?: string | null
): string {
  if (!airport) return "";
  const baseCityClean = cleanAirportCityNameForHotel(airport.city);
  const baseCityNorm = normalizeAirportText(baseCityClean);
  const iataNorm = normalizeAirportText(airport.iata);

  // 1. Verifica se o texto digitado bate com o conteúdo entre parênteses (ex.: digitou "Machu Picchu" em "Cusco (Machu Picchu)")
  const cleanTyped = String(typedQuery || "").trim();
  const typedNorm = normalizeAirportText(cleanTyped);
  if (
    typedNorm.length >= 3 &&
    typedNorm !== iataNorm &&
    typedNorm !== baseCityNorm &&
    !baseCityNorm.startsWith(typedNorm)
  ) {
    const parenMatch = String(airport.city || "").match(/\(([^)]+)\)/);
    if (parenMatch && parenMatch[1]) {
      const parenLabel = parenMatch[1].trim();
      const parenNorm = normalizeAirportText(parenLabel);
      if (
        (parenNorm === typedNorm || parenNorm.startsWith(typedNorm)) &&
        !GENERIC_REGION_OR_AIRPORT_NICKNAMES.has(parenNorm) &&
        !["newark", "laguardia", "denpasar"].includes(parenNorm)
      ) {
        return parenLabel;
      }
    }

    // Verifica se o texto digitado bate com algum alias específico deste aeroporto
    const aliases = getAirportAliases(airport.iata);
    const matchedTypedAlias = aliases.find((al) => {
      const alNorm = normalizeAirportText(al);
      return alNorm === typedNorm || alNorm.startsWith(typedNorm);
    });
    if (matchedTypedAlias) {
      const hitNorm = normalizeAirportText(matchedTypedAlias);
      if (
        !GENERIC_REGION_OR_AIRPORT_NICKNAMES.has(hitNorm) &&
        hitNorm !== baseCityNorm
      ) {
        return matchedTypedAlias;
      }
    }
  }

  // 2. Caso o motor de busca já tenha anexado `airport.matchedAlias`
  const alias = String(airport.matchedAlias || "").trim();
  if (!alias) return "";
  const aliasNorm = normalizeAirportText(alias);
  if (
    GENERIC_REGION_OR_AIRPORT_NICKNAMES.has(aliasNorm) ||
    aliasNorm === baseCityNorm ||
    aliasNorm === iataNorm
  ) {
    return "";
  }
  return alias;
}
