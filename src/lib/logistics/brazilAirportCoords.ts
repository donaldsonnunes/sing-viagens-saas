/**
 * Catálogo georreferenciado (lat/lon) dos principais aeroportos comerciais do Brasil
 * e hubs internacionais de eventos + fallback de coordenadas de cidades brasileiras
 * para busca de aeroportos alternativos por raio (km) sem custo de API.
 */

export interface GeoAirportRecord {
  iata: string;
  name: string;
  city: string;
  state: string;
  country: string;
  lat: number;
  lon: number;
  isPrimaryHub: boolean;
}

export const GEO_AIRPORTS: GeoAirportRecord[] = [
  // SÃO PAULO & SUDESTE
  { iata: "GRU", name: "Aeroporto Internacional de Guarulhos", city: "São Paulo", state: "SP", country: "BR", lat: -23.4356, lon: -46.4731, isPrimaryHub: true },
  { iata: "CGH", name: "Aeroporto de Congonhas", city: "São Paulo", state: "SP", country: "BR", lat: -23.6261, lon: -46.6564, isPrimaryHub: true },
  { iata: "VCP", name: "Aeroporto Internacional de Viracopos", city: "Campinas", state: "SP", country: "BR", lat: -23.0074, lon: -47.1345, isPrimaryHub: true },
  { iata: "RAO", name: "Aeroporto Leite Lopes", city: "Ribeirão Preto", state: "SP", country: "BR", lat: -21.1364, lon: -47.7767, isPrimaryHub: false },
  { iata: "SJP", name: "Aeroporto Prof. Eribelto Manoel Reino", city: "São José do Rio Preto", state: "SP", country: "BR", lat: -20.8166, lon: -49.4065, isPrimaryHub: false },
  { iata: "PPB", name: "Aeroporto de Presidente Prudente", city: "Presidente Prudente", state: "SP", country: "BR", lat: -22.1751, lon: -51.4246, isPrimaryHub: false },
  { iata: "JTC", name: "Aeroporto de Bauru-Arealva", city: "Bauru", state: "SP", country: "BR", lat: -22.1578, lon: -49.0683, isPrimaryHub: false },
  { iata: "GIG", name: "Aeroporto Internacional do Galeão", city: "Rio de Janeiro", state: "RJ", country: "BR", lat: -22.8099, lon: -43.2506, isPrimaryHub: true },
  { iata: "SDU", name: "Aeroporto Santos Dumont", city: "Rio de Janeiro", state: "RJ", country: "BR", lat: -22.9105, lon: -43.1631, isPrimaryHub: true },
  { iata: "CFB", name: "Aeroporto Internacional de Cabo Frio", city: "Cabo Frio", state: "RJ", country: "BR", lat: -22.9217, lon: -42.0743, isPrimaryHub: false },
  { iata: "CNF", name: "Aeroporto Internacional de Confins", city: "Belo Horizonte", state: "MG", country: "BR", lat: -19.6244, lon: -43.9719, isPrimaryHub: true },
  { iata: "UDI", name: "Aeroporto Ten. Cel. Aviador César Bombonato", city: "Uberlândia", state: "MG", country: "BR", lat: -18.8828, lon: -48.2256, isPrimaryHub: false },
  { iata: "IZA", name: "Aeroporto Regional da Zona da Mata", city: "Juiz de Fora", state: "MG", country: "BR", lat: -21.5131, lon: -43.1731, isPrimaryHub: false },
  { iata: "MOC", name: "Aeroporto Mário Ribeiro", city: "Montes Claros", state: "MG", country: "BR", lat: -16.7069, lon: -43.8189, isPrimaryHub: false },
  { iata: "IPN", name: "Aeroporto do Vale do Aço", city: "Ipatinga", state: "MG", country: "BR", lat: -19.4707, lon: -42.4876, isPrimaryHub: false },
  { iata: "VIX", name: "Aeroporto Eurico de Aguiar Salles", city: "Vitória", state: "ES", country: "BR", lat: -20.2581, lon: -40.2864, isPrimaryHub: true },

  // SUL
  { iata: "CWB", name: "Aeroporto Internacional Afonso Pena", city: "Curitiba", state: "PR", country: "BR", lat: -25.5285, lon: -49.1758, isPrimaryHub: true },
  { iata: "IGU", name: "Aeroporto Internacional das Cataratas", city: "Foz do Iguaçu", state: "PR", country: "BR", lat: -25.5962, lon: -54.4872, isPrimaryHub: true },
  { iata: "LDB", name: "Aeroporto Gov. José Richa", city: "Londrina", state: "PR", country: "BR", lat: -23.3336, lon: -51.1301, isPrimaryHub: false },
  { iata: "MGF", name: "Aeroporto Regional Silvio Name Júnior", city: "Maringá", state: "PR", country: "BR", lat: -23.4764, lon: -52.0164, isPrimaryHub: false },
  { iata: "CAC", name: "Aeroporto Regional do Oeste", city: "Cascavel", state: "PR", country: "BR", lat: -25.0003, lon: -53.5008, isPrimaryHub: false },
  { iata: "FLN", name: "Aeroporto Internacional Hercílio Luz", city: "Florianópolis", state: "SC", country: "BR", lat: -27.6703, lon: -48.5525, isPrimaryHub: true },
  { iata: "NVT", name: "Aeroporto Internacional de Navegantes", city: "Navegantes", state: "SC", country: "BR", lat: -26.8799, lon: -48.6514, isPrimaryHub: true },
  { iata: "JOI", name: "Aeroporto Lauro Carneiro de Loyola", city: "Joinville", state: "SC", country: "BR", lat: -26.2245, lon: -48.7974, isPrimaryHub: false },
  { iata: "XAP", name: "Aeroporto Serafin Enoss Bertaso", city: "Chapecó", state: "SC", country: "BR", lat: -27.1342, lon: -52.6566, isPrimaryHub: false },
  { iata: "JJG", name: "Aeroporto Regional Sul (Jaguaruna)", city: "Jaguaruna", state: "SC", country: "BR", lat: -28.6753, lon: -49.0603, isPrimaryHub: false },
  { iata: "POA", name: "Aeroporto Internacional Salgado Filho", city: "Porto Alegre", state: "RS", country: "BR", lat: -29.9944, lon: -51.1714, isPrimaryHub: true },
  { iata: "CXJ", name: "Aeroporto Regional Hugo Cantergiani", city: "Caxias do Sul", state: "RS", country: "BR", lat: -29.1971, lon: -51.1875, isPrimaryHub: false },
  { iata: "PFB", name: "Aeroporto Lauro Kortz", city: "Passo Fundo", state: "RS", country: "BR", lat: -28.2440, lon: -52.3266, isPrimaryHub: false },
  { iata: "PET", name: "Aeroporto Internacional de Pelotas", city: "Pelotas", state: "RS", country: "BR", lat: -31.7184, lon: -52.3277, isPrimaryHub: false },
  { iata: "RIA", name: "Aeroporto de Santa Maria", city: "Santa Maria", state: "RS", country: "BR", lat: -29.7114, lon: -53.6882, isPrimaryHub: false },

  // CENTRO-OESTE
  { iata: "BSB", name: "Aeroporto Internacional Juscelino Kubitschek", city: "Brasília", state: "DF", country: "BR", lat: -15.8711, lon: -47.9186, isPrimaryHub: true },
  { iata: "GYN", name: "Aeroporto Santa Genoveva", city: "Goiânia", state: "GO", country: "BR", lat: -16.6320, lon: -49.2207, isPrimaryHub: true },
  { iata: "CLV", name: "Aeroporto Nelson Ribeiro Guimarães", city: "Caldas Novas", state: "GO", country: "BR", lat: -17.7253, lon: -48.6075, isPrimaryHub: false },
  { iata: "CGB", name: "Aeroporto Internacional Marechal Rondon", city: "Cuiabá", state: "MT", country: "BR", lat: -15.6529, lon: -56.1167, isPrimaryHub: true },
  { iata: "OPS", name: "Aeroporto Presidente João Batista Figueiredo", city: "Sinop", state: "MT", country: "BR", lat: -11.8850, lon: -55.5861, isPrimaryHub: false },
  { iata: "CGR", name: "Aeroporto Internacional de Campo Grande", city: "Campo Grande", state: "MS", country: "BR", lat: -20.4687, lon: -54.6725, isPrimaryHub: true },
  { iata: "BYO", name: "Aeroporto Regional de Bonito", city: "Bonito", state: "MS", country: "BR", lat: -21.2472, lon: -56.4525, isPrimaryHub: false },

  // NORDESTE
  { iata: "SSA", name: "Aeroporto Internacional de Salvador", city: "Salvador", state: "BA", country: "BR", lat: -12.9086, lon: -38.3225, isPrimaryHub: true },
  { iata: "BPS", name: "Aeroporto Internacional de Porto Seguro", city: "Porto Seguro", state: "BA", country: "BR", lat: -16.4386, lon: -39.0809, isPrimaryHub: true },
  { iata: "IOS", name: "Aeroporto Jorge Amado", city: "Ilhéus", state: "BA", country: "BR", lat: -14.8160, lon: -39.0332, isPrimaryHub: false },
  { iata: "VDC", name: "Aeroporto Glauber Rocha", city: "Vitória da Conquista", state: "BA", country: "BR", lat: -14.9078, lon: -40.9150, isPrimaryHub: false },
  { iata: "REC", name: "Aeroporto Internacional dos Guararapes", city: "Recife", state: "PE", country: "BR", lat: -8.1265, lon: -34.9236, isPrimaryHub: true },
  { iata: "PNZ", name: "Aeroporto Senador Nilo Coelho", city: "Petrolina", state: "PE", country: "BR", lat: -9.3624, lon: -40.5691, isPrimaryHub: false },
  { iata: "FOR", name: "Aeroporto Internacional Pinto Martins", city: "Fortaleza", state: "CE", country: "BR", lat: -3.7763, lon: -38.5326, isPrimaryHub: true },
  { iata: "JDO", name: "Aeroporto Orlando Bezerra de Menezes", city: "Juazeiro do Norte", state: "CE", country: "BR", lat: -7.2189, lon: -39.2701, isPrimaryHub: false },
  { iata: "JJD", name: "Aeroporto Regional Comandante Ariston Pessoa", city: "Jericoacoara", state: "CE", country: "BR", lat: -2.9065, lon: -40.3581, isPrimaryHub: false },
  { iata: "NAT", name: "Aeroporto Internacional de Natal", city: "Natal", state: "RN", country: "BR", lat: -5.7681, lon: -35.3761, isPrimaryHub: true },
  { iata: "MCZ", name: "Aeroporto Internacional Zumbi dos Palmares", city: "Maceió", state: "AL", country: "BR", lat: -9.5108, lon: -35.7917, isPrimaryHub: true },
  { iata: "JPA", name: "Aeroporto Internacional Presidente Castro Pinto", city: "João Pessoa", state: "PB", country: "BR", lat: -7.1458, lon: -34.9486, isPrimaryHub: true },
  { iata: "CPV", name: "Aeroporto Presidente João Suassuna", city: "Campina Grande", state: "PB", country: "BR", lat: -7.2699, lon: -35.8964, isPrimaryHub: false },
  { iata: "AJU", name: "Aeroporto Internacional Santa Maria", city: "Aracaju", state: "SE", country: "BR", lat: -10.9840, lon: -37.0703, isPrimaryHub: true },
  { iata: "SLZ", name: "Aeroporto Internacional Marechal Cunha Machado", city: "São Luís", state: "MA", country: "BR", lat: -2.5854, lon: -44.2341, isPrimaryHub: true },
  { iata: "IMP", name: "Aeroporto Prefeito Renato Moreira", city: "Imperatriz", state: "MA", country: "BR", lat: -5.5313, lon: -47.4600, isPrimaryHub: false },
  { iata: "THE", name: "Aeroporto Senador Petrônio Portella", city: "Teresina", state: "PI", country: "BR", lat: -5.0599, lon: -42.8235, isPrimaryHub: true },

  // NORTE
  { iata: "MAO", name: "Aeroporto Internacional Eduardo Gomes", city: "Manaus", state: "AM", country: "BR", lat: -3.0386, lon: -60.0497, isPrimaryHub: true },
  { iata: "BEL", name: "Aeroporto Internacional de Val-de-Cans", city: "Belém", state: "PA", country: "BR", lat: -1.3793, lon: -48.4763, isPrimaryHub: true },
  { iata: "STM", name: "Aeroporto Maestro Wilson Fonseca", city: "Santarém", state: "PA", country: "BR", lat: -2.4247, lon: -54.7859, isPrimaryHub: false },
  { iata: "MAB", name: "Aeroporto João Correa da Rocha", city: "Marabá", state: "PA", country: "BR", lat: -5.3686, lon: -49.1380, isPrimaryHub: false },
  { iata: "PMW", name: "Aeroporto Brigadeiro Lysias Rodrigues", city: "Palmas", state: "TO", country: "BR", lat: -10.2915, lon: -48.3570, isPrimaryHub: true },
  { iata: "PVH", name: "Aeroporto Internacional Gov. Jorge Teixeira", city: "Porto Velho", state: "RO", country: "BR", lat: -8.7093, lon: -63.9023, isPrimaryHub: true },
  { iata: "RBR", name: "Aeroporto Internacional Plácido de Castro", city: "Rio Branco", state: "AC", country: "BR", lat: -9.8689, lon: -67.8981, isPrimaryHub: true },
  { iata: "MCP", name: "Aeroporto Internacional Alberto Alcolumbre", city: "Macapá", state: "AP", country: "BR", lat: 0.0507, lon: -51.0722, isPrimaryHub: true },
  { iata: "BVB", name: "Aeroporto Internacional Atlas Brasil Cantanhede", city: "Boa Vista", state: "RR", country: "BR", lat: 2.8463, lon: -60.6901, isPrimaryHub: true },

  // HUBS INTERNACIONAIS DE SHOWS
  { iata: "LIS", name: "Aeroporto Humberto Delgado", city: "Lisboa", state: "PT", country: "PT", lat: 38.7813, lon: -9.1359, isPrimaryHub: true },
  { iata: "OPO", name: "Aeroporto Francisco Sá Carneiro", city: "Porto", state: "PT", country: "PT", lat: 41.2481, lon: -8.6814, isPrimaryHub: true },
  { iata: "MAD", name: "Aeroporto Adolfo Suárez Madrid-Barajas", city: "Madrid", state: "ES", country: "ES", lat: 40.4936, lon: -3.5668, isPrimaryHub: true },
  { iata: "MIA", name: "Miami International Airport", city: "Miami", state: "FL", country: "US", lat: 25.7959, lon: -80.2870, isPrimaryHub: true },
  { iata: "FLL", name: "Fort Lauderdale-Hollywood International Airport", city: "Fort Lauderdale", state: "FL", country: "US", lat: 26.0726, lon: -80.1527, isPrimaryHub: false },
  { iata: "MCO", name: "Orlando International Airport", city: "Orlando", state: "FL", country: "US", lat: 28.4294, lon: -81.3090, isPrimaryHub: true },
  { iata: "JFK", name: "John F. Kennedy International Airport", city: "New York", state: "NY", country: "US", lat: 40.6413, lon: -73.7781, isPrimaryHub: true },
  { iata: "EZE", name: "Aeroporto Internacional de Ezeiza", city: "Buenos Aires", state: "BA", country: "AR", lat: -34.8222, lon: -58.5358, isPrimaryHub: true },
  { iata: "AEP", name: "Aeroparque Jorge Newbery", city: "Buenos Aires", state: "BA", country: "AR", lat: -34.5592, lon: -58.4156, isPrimaryHub: true },
  { iata: "SCL", name: "Aeropuerto Arturo Merino Benítez", city: "Santiago", state: "RM", country: "CL", lat: -33.3930, lon: -70.7858, isPrimaryHub: true },
];

/**
 * Fallback offline para cidades brasileiras populares de shows/festivais sem aeroporto próprio
 * (garante resiliência mesmo em caso de timeout/falha da API Nominatim).
 */
export const BRAZIL_CITY_COORDS_FALLBACK: Array<{
  match: string;
  city: string;
  state: string;
  lat: number;
  lon: number;
}> = [
  { match: "barretos", city: "Barretos", state: "SP", lat: -20.5571, lon: -48.5678 },
  { match: "gramado", city: "Gramado", state: "RS", lat: -29.3746, lon: -50.8764 },
  { match: "canela", city: "Canela", state: "RS", lat: -29.3646, lon: -50.8117 },
  { match: "balneario camboriu", city: "Balneário Camboriú", state: "SC", lat: -26.9906, lon: -48.6348 },
  { match: "blumenau", city: "Blumenau", state: "SC", lat: -26.9194, lon: -49.0661 },
  { match: "campos do jordao", city: "Campos do Jordão", state: "SP", lat: -22.7394, lon: -45.5914 },
  { match: "santos", city: "Santos", state: "SP", lat: -23.9608, lon: -46.3336 },
  { match: "sorocaba", city: "Sorocaba", state: "SP", lat: -23.5015, lon: -47.4526 },
  { match: "jaguariuna", city: "Jaguariúna", state: "SP", lat: -22.7058, lon: -46.9853 },
  { match: "americana", city: "Americana", state: "SP", lat: -22.7392, lon: -47.3314 },
  { match: "piracicaba", city: "Piracicaba", state: "SP", lat: -22.7338, lon: -47.6476 },
  { match: "sao jose dos campos", city: "São José dos Campos", state: "SP", lat: -23.2237, lon: -45.9009 },
  { match: "petropolis", city: "Petrópolis", state: "RJ", lat: -22.5050, lon: -43.1786 },
  { match: "buzios", city: "Armação dos Búzios", state: "RJ", lat: -22.7469, lon: -41.8817 },
  { match: "angra dos reis", city: "Angra dos Reis", state: "RJ", lat: -23.0067, lon: -44.3181 },
  { match: "ouro preto", city: "Ouro Preto", state: "MG", lat: -20.3856, lon: -43.5036 },
  { match: "pocos de caldas", city: "Poços de Caldas", state: "MG", lat: -21.7878, lon: -46.5613 },
  { match: "pirenopolis", city: "Pirenópolis", state: "GO", lat: -15.8516, lon: -48.9589 },
  { match: "caruaru", city: "Caruaru", state: "PE", lat: -8.2845, lon: -35.9699 },
  { match: "porto de galinhas", city: "Porto de Galinhas", state: "PE", lat: -8.5068, lon: -35.0005 },
  { match: "trancoso", city: "Trancoso", state: "BA", lat: -16.5912, lon: -39.0937 },
  { match: "praia do forte", city: "Praia do Forte", state: "BA", lat: -12.5781, lon: -38.0049 },
  { match: "londrina", city: "Londrina", state: "PR", lat: -23.3045, lon: -51.1696 },
  { match: "ponta grossa", city: "Ponta Grossa", state: "PR", lat: -25.0916, lon: -50.1668 },
  { match: "sao paulo", city: "São Paulo", state: "SP", lat: -23.5505, lon: -46.6333 },
  { match: "rio de janeiro", city: "Rio de Janeiro", state: "RJ", lat: -22.9068, lon: -43.1729 },
  { match: "belo horizonte", city: "Belo Horizonte", state: "MG", lat: -19.9167, lon: -43.9345 },
  { match: "curitiba", city: "Curitiba", state: "PR", lat: -25.4284, lon: -49.2733 },
  { match: "porto alegre", city: "Porto Alegre", state: "RS", lat: -30.0346, lon: -51.2177 },
  { match: "florianopolis", city: "Florianópolis", state: "SC", lat: -27.5954, lon: -48.5480 },
  { match: "brasilia", city: "Brasília", state: "DF", lat: -15.7939, lon: -47.8828 },
  { match: "goiania", city: "Goiânia", state: "GO", lat: -16.6869, lon: -49.2648 },
  { match: "salvador", city: "Salvador", state: "BA", lat: -12.9714, lon: -38.5014 },
  { match: "recife", city: "Recife", state: "PE", lat: -8.0476, lon: -34.8770 },
  { match: "fortaleza", city: "Fortaleza", state: "CE", lat: -3.7319, lon: -38.5267 },
  { match: "campinas", city: "Campinas", state: "SP", lat: -22.9099, lon: -47.0626 },
  { match: "ribeirao preto", city: "Ribeirão Preto", state: "SP", lat: -21.1704, lon: -47.8103 },
];
