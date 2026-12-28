import PetaPageClient from '@/components/PetaPageClient';

export default function AdminPetaPage() {
  return <PetaPageClient apiUrl="/api/admin/pantau" pantauBase="/admin/pantau" />;
}
