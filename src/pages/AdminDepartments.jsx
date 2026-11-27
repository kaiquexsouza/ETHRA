import { useEffect, useMemo, useState } from 'react';
import { loadAdminCatalogReferences } from '@/modules/administration/services/userAccessService';
import CatalogPage from '@/components/admin/CatalogPage';

export default function AdminDepartments() {
  const [orgs, setOrgs] = useState([]);
  const [deps, setDeps] = useState([]);
  const [positions, setPositions] = useState([]);
  useEffect(() => {
    loadAdminCatalogReferences().then(({ organizations, departments, positions }) => {
      setOrgs(organizations);
      setDeps(departments);
      setPositions(positions);
    });
  }, []);
  const departmentOptions = useMemo(
    () => deps.map((d) => ({ value: d.id, label: d.name })),
    [deps],
  );
  const positionOptions = useMemo(
    () => positions.map((p) => ({ value: p.id, label: p.title })),
    [positions],
  );
  const fields = [
    {
      name: 'organization_id',
      label: 'Organização',
      type: 'select',
      required: true,
      options: orgs.map((o) => ({ value: o.id, label: o.name })),
    },
    { name: 'name', label: 'Nome do setor', required: true },
    { name: 'code', label: 'Código / sigla' },
    {
      name: 'parent_department_id',
      label: 'Setor hierarquicamente superior',
      type: 'select',
      options: departmentOptions,
    },
    {
      name: 'responsible_position_id',
      label: 'Função responsável no organograma',
      type: 'select',
      options: positionOptions,
    },
    {
      name: 'approval_mode',
      label: 'Regra de liberação',
      type: 'select',
      options: [
        { value: 'department_head', label: 'Função responsável do próprio setor' },
        { value: 'parent_head', label: 'Função responsável do setor superior' },
        { value: 'none', label: 'Sem aprovação superior' },
      ],
    },
  ];
  const functionFor = (dep) => {
    if (dep.approval_mode === 'none' || dep.approval_required === false)
      return 'Sem aprovação superior';
    const parent = deps.find((d) => d.id === dep.parent_department_id);
    const position =
      positions.find((p) => p.id === dep.responsible_position_id) ||
      positions.find((p) => p.department_id === dep.id && p.can_approve_requests);
    const parentPosition =
      parent &&
      (positions.find((p) => p.id === parent.responsible_position_id) ||
        positions.find((p) => p.department_id === parent.id && p.can_approve_requests));
    return (
      (dep.approval_mode === 'parent_head' ? parentPosition || position : position)?.title ||
      'Função hierárquica não definida'
    );
  };
  const columns = [
    { key: 'name', label: 'Setor' },
    {
      key: 'parent_department_id',
      label: 'Superior',
      render: (value) => deps.find((d) => d.id === value)?.name || '—',
    },
    {
      key: 'responsible_position_id',
      label: 'Função responsável',
      render: (_, item) => functionFor(item),
    },
    {
      key: 'approval_user_id',
      label: 'Usuário ocupante',
      render: (value, item) => {
        const position =
          positions.find((p) => p.id === item.responsible_position_id) ||
          positions.find((p) => p.department_id === item.id && p.can_approve_requests);
        return position?.holder_user_id ? 'Vinculado' : 'Pendente';
      },
    },
    { key: 'status', label: 'Situação' },
  ];
  return (
    <CatalogPage
      entity="Department"
      title="Setores e hierarquia"
      description="Configure a estrutura e a função responsável por cada setor. Pessoas são vinculadas aos cargos somente em Administração → Usuários; nomes de colaboradores não fazem parte da estrutura fixa."
      fields={fields}
      columns={columns}
    />
  );
}
