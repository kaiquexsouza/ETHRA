const PAGE_SIZE = 50;
const USER_FIELDS = [
  'id',
  'email',
  'full_name',
  'role',
  'status',
  'organization_id',
  'department_id',
  'position_id',
  'access_profile_id',
];

export function createUserDirectoryReader(data) {
  async function page(repository, query, pageIndex = 0, fields) {
    if (!Number.isSafeInteger(pageIndex) || pageIndex < 0) throw new Error('Página inválida.');
    const rows = await repository.filter(query, 'id', PAGE_SIZE + 1, pageIndex * PAGE_SIZE, fields);
    if (!Array.isArray(rows))
      throw new Error('A consulta de usuários não retornou uma lista válida.');
    return {
      rows: rows.slice(0, PAGE_SIZE),
      hasNext: rows.length > PAGE_SIZE,
      page: pageIndex,
      pageSize: PAGE_SIZE,
    };
  }
  return {
    listUsers({ page: pageIndex = 0, organizationId = '', status = '', email = '' } = {}) {
      if (status && !['active', 'inactive'].includes(status)) throw new Error('Situação inválida.');
      const query = {};
      if (organizationId) query.organization_id = organizationId;
      if (status) query.status = status;
      if (email.trim()) query.email = email.trim().toLowerCase();
      return page(data.User, query, pageIndex, USER_FIELDS);
    },
    listInvitations({ page: pageIndex = 0 } = {}) {
      return page(data.UserInvitation, { status: 'pending' }, pageIndex);
    },
    async findInvitationAccount(invitation) {
      const email = invitation?.email?.trim().toLowerCase();
      if (!email || invitation.status !== 'pending') throw new Error('Convite pendente inválido.');
      const users = await data.User.filter({ email }, 'id', 2, 0, USER_FIELDS);
      if (users.length !== 1)
        throw new Error(
          users.length
            ? 'Há mais de uma conta para este e-mail. Solicite revisão administrativa.'
            : 'A conta ainda não foi localizada. O colaborador precisa aceitar o convite antes da revisão.',
        );
      if (users[0].role === 'admin')
        throw new Error('Contas mestre não são configuradas por convites.');
      return users[0];
    },
    async assertInvitationAvailable(form) {
      const email = form.email.trim().toLowerCase();
      const queries = [
        data.User.filter({ email }, 'id', 1),
        data.UserInvitation.filter({ email, status: 'pending' }, 'id', 1),
        form.position_id
          ? data.UserInvitation.filter(
              { position_id: form.position_id, status: 'pending' },
              'id',
              1,
            )
          : Promise.resolve([]),
      ];
      const [users, invitations, positions] = await Promise.all(queries);
      if (users.length)
        throw new Error(
          'Já existe uma conta com este e-mail. Localize o usuário e revise seu acesso.',
        );
      if (invitations.length) throw new Error('Já existe um convite pendente para este e-mail.');
      if (positions.length)
        throw new Error('Este cargo já está reservado em outro convite pendente.');
    },
  };
}
