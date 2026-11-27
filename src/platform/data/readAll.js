// Provider-neutral complete read with a bounded result; never silently returns a partial total.
export async function readAll(repository, query = {}, sort = 'id', maximum = 10000) {
  const rows = [];
  for (let skip = 0; skip <= maximum; skip += 250) {
    const page = await repository.filter(query, sort, 250, skip);
    if (!Array.isArray(page) || rows.length + page.length > maximum)
      throw new Error(
        'Consulta excede o limite seguro; refine o recorte. Nenhum total parcial foi apresentado.',
      );
    rows.push(...page);
    if (page.length < 250) return rows;
  }
  throw new Error('Não foi possível concluir a consulta.');
}
