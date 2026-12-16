import { NavLink, Link, Outlet } from 'react-router-dom'
import { signOut } from 'firebase/auth'
import { auth } from '../../../firebase'
import 'bootstrap-icons/font/bootstrap-icons.css'

// Same shell as the dashboard: dark sidebar on the left, the page on the right
function AdminLayout() {
  const user = auth.currentUser

  return (
    <div className="d-flex vh-100">
      <div
        className="bg-dark text-white vh-100 p-3 d-flex flex-column flex-shrink-0"
        style={{ width: "175px" }}
      >
        <div className="d-flex align-items-center gap-2 mb-1 px-1">
          <img src="/vigila.svg" alt="" width={28} height={28} />
          <span className="fw-bold" style={{ fontSize: 18, letterSpacing: 0.5 }}>VIGILA</span>
        </div>
        <div className="px-1 mb-2 text-secondary" style={{ fontSize: 12 }}>Admin console</div>

        <hr className="bg-light my-2" />

        <ul className="mb-4 nav flex-column">
          <li className="nav-item">
            <NavLink to="requests"
              className={({ isActive }) =>
                `nav-link p-1 mb-1 rounded ${isActive ? 'bg-white text-dark' : 'text-white'}`
              }>
              <i className="bi bi-bag me-1" aria-hidden="true" />
              Orders
            </NavLink>
          </li>
          <li className="nav-item">
            <NavLink to="system"
              className={({ isActive }) =>
                `nav-link p-1 mb-1 rounded ${isActive ? 'bg-white text-dark' : 'text-white'}`
              }>
              <i className="bi bi-gear me-1" aria-hidden="true" />
              System
            </NavLink>
          </li>
          <li className="nav-item">
            <Link to="/dashboard" className="nav-link p-1 mb-1 rounded text-white">
              <i className="bi bi-arrow-left me-1" aria-hidden="true" />
              Dashboard
            </Link>
          </li>
        </ul>

        <div>
          <hr className="bg-light my-2" />
          <div className="d-flex align-items-center gap-2 mb-2 px-1">
            <i className="bi bi-person-circle flex-shrink-0" style={{ fontSize: 24 }} aria-hidden="true" />
            <div className="text-break" style={{ fontSize: 13, minWidth: 0 }}>
              {user?.email}
            </div>
          </div>
          <button className="btn btn-outline-light btn-sm w-100" onClick={() => signOut(auth)}>
            <i className="bi bi-box-arrow-left me-2" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </div>

      <div className="flex-grow-1 overflow-auto" style={{ minWidth: 0 }}>
        <Outlet />
      </div>
    </div>
  )
}

export default AdminLayout
