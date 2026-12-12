import { useParams } from "react-router-dom";
import DepartmentsPage from "./DepartmentsShared";
import { useDepartmentContent } from "./useDepartmentContent";

// The department list, profiles, programmes, faculty and events now come from the
// database (academic catalogue + website content). Nothing is hard-coded here.
export default function CommerceDepartments({ initialDept }) {
  const { deptId } = useParams();
  const { toppers, ...faculty } = useDepartmentContent("Commerce");
  const resolved = initialDept ?? deptId ?? null;
  return <DepartmentsPage faculty={faculty} toppers={toppers} initialDept={resolved} />;
}
