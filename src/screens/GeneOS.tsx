// geneOS: what a cell can make. Two views share one header: the project's strains with what is recorded of each,
// and the maximum yield a genome-scale model allows. Titre is fermOS's result.
import { useStore } from '@/store';
import { useRoute } from '@/router';
import { PageHeader } from '@/components/ui';
import { OwnerTabs, activeTab, type OwnerTab } from '@/components/OwnerTabs';
import GeneOSModel from './GeneOSModel';
import Organisms from './Organisms';

export default function GeneOS() {
  const route = useRoute();
  const strains = useStore((s) => s.strains.length);
  const tabs: OwnerTab[] = [
    { label: 'Strains', to: '/geneos/hosts', badge: strains },
    { label: 'Maximum yield', to: '/geneos/model' },
  ];

  return (
    <>
      <PageHeader title="geneOS" subtitle="Strains, and genome-scale models for calculating maximum yields." />
      <OwnerTabs tabs={tabs} />
      {activeTab(route.path, tabs) === '/geneos/model' ? <GeneOSModel /> : <Organisms />}
    </>
  );
}
