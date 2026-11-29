import { PageTitle } from "@/components/admin/ui";
import { PlanForm } from "@/components/admin/PlanForm";
import { getCostSettings } from "@/lib/settings";
import { createPlan } from "../actions";
import { requireAdmin } from "@/lib/auth";

export default async function NewPlanPage() {
  // Contrôle ici et pas seulement dans le layout : Next rend la page en parallèle du layout,
  // ses données partiraient sinon dans la réponse de redirection envoyée aux visiteurs non connectés.
  await requireAdmin();
  return (
    <>
      <PageTitle title="Nouveau modèle" />
      <PlanForm action={createPlan} cost={await getCostSettings()} />
    </>
  );
}
