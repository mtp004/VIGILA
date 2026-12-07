import { Outlet } from 'react-router-dom'

function AdminLayout() {
  return (
    <div className="container py-4">
      <h1>Admin Console</h1>
      <Outlet />
    </div>
  )
}

export default AdminLayout