import PersonalClinicalHome from './PersonalClinicalHome';

export default function ClinicalHomePanel({ data, loading, onRefresh, onSelectPatient }) {
  return (
    <PersonalClinicalHome
      data={data}
      loading={loading}
      onRefresh={onRefresh}
      onSelectPatient={onSelectPatient}
    />
  );
}
