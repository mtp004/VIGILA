import { useState } from "react";
import { useOutletContext } from "react-router-dom";
import VolumeModal from "./VolumeModal";
import VolumeProfileModal from "./VolumeProfileModal";
import PositionSizingModal from "./PositionSizingModal";
import VolumeAlertCard from "./VolumeAlertCard";
import VolumeProfileAlertCard from "./VolumeProfileAlertCard";
import { type DashboardOutletContext } from "./Dashboard";
import Tour, { TourButton, useFirstVisitTour, type TourStep } from "./Tour";
import "bootstrap/dist/js/bootstrap.bundle.min.js"; 

const TOUR_STEPS: TourStep[] = [
  {
    title: "Welcome to stock alerts",
    body: "Vigila watches the stocks you pick and emails you when something unusual happens. Here's a quick look around.",
  },
  {
    target: "menu",
    title: "Create alerts here",
    body: "Open the menu to add a Volume or Volume Profile alert, or to use the Position sizing calculator.",
  },
  {
    target: "volume-section",
    title: "Volume alerts",
    body: "Every stock you add for volume alerts is listed here. Click the heading to collapse or expand the list.",
  },
  {
    target: "volume-trigger",
    title: "Last time it fired",
    body: "Shows when this stock last triggered an alert. The badge turns red for recent alerts and green for older ones.",
    skipIfMissing: true,
  },
  {
    target: "volume-remove",
    title: "Remove an alert",
    body: "Click x to stop watching a stock. You can add it back any time from the menu.",
    skipIfMissing: true,
  },
  {
    target: "profile-section",
    title: "Volume Profile alerts",
    body: "Your Volume Profile alerts live in their own list below, and work the same way.",
  },
  {
    target: "help",
    title: "That's it!",
    body: "Click ? any time to see this tour again.",
  },
];

const StockAlertPage = () => {
  const {
    userSymbols, symbolsError, fetchSymbols, handleRemoveSymbol,
    userProfileSymbols, profileSymbolsError, fetchProfileSymbols, handleRemoveProfileSymbol,
  } = useOutletContext<DashboardOutletContext>();

  const [showVolumePopup, setShowVolumePopup] = useState(false);
  const [showVolumeProfilePopup, setShowVolumeProfilePopup] = useState(false);
  const [showPositionSizingPopup, setShowPositionSizingPopup] = useState(false);
  const [volumeSectionExpanded, setVolumeSectionExpanded] = useState(true);
  const [volumeProfileSectionExpanded, setVolumeProfileSectionExpanded] = useState(true);
  const [tourOpen, setTourOpen] = useFirstVisitTour("stocks");

  const startTour = () => {
    // Open both lists so their rows can be pointed at.
    setVolumeSectionExpanded(true);
    setVolumeProfileSectionExpanded(true);
    setTourOpen(true);
  };

  return (
    <div className="vh-100 d-flex flex-column">
      <div className="d-flex justify-content-between align-items-center p-3 pb-0">
        <h3 className="mb-0">Notification list</h3>
        <div className="d-flex align-items-center gap-2">
          <TourButton onClick={startTour} />
          <div className="dropdown" data-tour="menu">
            <button className="btn btn-primary dropdown-toggle" type="button"
              data-bs-toggle="dropdown" data-bs-auto-close="outside">Menu</button>
            <ul className="dropdown-menu dropdown-menu-end">
              <li>
                <h6 className="dropdown-header" style={{ fontWeight: 700, color: "var(--bs-body-color, #212529)", textDecoration: "underline" }}>
                  Alerts
                </h6>
              </li>
              <li>
                <a
                  className="dropdown-item"
                  href="#"
                  style={{ paddingLeft: "2rem" }}
                  onClick={(e) => { e.preventDefault(); setShowVolumePopup(true); }}
                >
                  &bull; Volume
                </a>
              </li>
              <li>
                <a
                  className="dropdown-item"
                  href="#"
                  style={{ paddingLeft: "2rem" }}
                  onClick={(e) => { e.preventDefault(); setShowVolumeProfilePopup(true); }}
                >
                  &bull; Volume Profile
                </a>
              </li>
              <li><hr className="dropdown-divider" /></li>
              <li>
                <h6 className="dropdown-header" style={{ fontWeight: 700, color: "var(--bs-body-color, #212529)", textDecoration: "underline" }}>
                  Analysis
                </h6>
              </li>
              <li>
                <a
                  className="dropdown-item"
                  href="#"
                  style={{ paddingLeft: "2rem" }}
                  onClick={(e) => { e.preventDefault(); setShowPositionSizingPopup(true); }}
                >
                  &bull; Position sizing
                </a>
              </li>
            </ul>
          </div>
        </div>
      </div>

      <div className="flex-grow-1 overflow-auto px-3 pt-2 d-flex flex-column">
        <button
          type="button"
          className="btn d-flex align-items-center gap-2 px-0 mb-2"
          style={{ width: "fit-content", color: "inherit" }}
          onClick={() => setVolumeSectionExpanded((prev) => !prev)}
          aria-expanded={volumeSectionExpanded}
          data-tour="volume-section"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            style={{
              transition: "transform 0.15s ease",
              transform: volumeSectionExpanded ? "rotate(90deg)" : "rotate(0deg)",
            }}
            aria-hidden="true"
          >
            <path
              d="M6 3l5 5-5 5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <h5 className="mb-0">Volume Alerts</h5>
        </button>

        {symbolsError && <div className="text-danger mb-2">{symbolsError}</div>}

        {volumeSectionExpanded && (
          <div className="mb-4">
            <VolumeAlertCard symbols={userSymbols} onRemove={handleRemoveSymbol} />
          </div>
        )}

        <button
          type="button"
          className="btn d-flex align-items-center gap-2 px-0 mb-2"
          style={{ width: "fit-content", color: "inherit" }}
          onClick={() => setVolumeProfileSectionExpanded((prev) => !prev)}
          aria-expanded={volumeProfileSectionExpanded}
          data-tour="profile-section"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            style={{
              transition: "transform 0.15s ease",
              transform: volumeProfileSectionExpanded ? "rotate(90deg)" : "rotate(0deg)",
            }}
            aria-hidden="true"
          >
            <path
              d="M6 3l5 5-5 5"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <h5 className="mb-0">Volume Profile Alerts</h5>
        </button>

        {profileSymbolsError && <div className="text-danger mb-2">{profileSymbolsError}</div>}

        {volumeProfileSectionExpanded && (
          <div className="mb-4">
            <VolumeProfileAlertCard symbols={userProfileSymbols} onRemove={handleRemoveProfileSymbol} />
          </div>
        )}
      </div>

      {showVolumePopup && (
        <>
          <div className="modal-backdrop show"></div>
          <div className="modal d-block" tabIndex={-1}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content">
                <div className="modal-header">
                  <h5 className="modal-title">Volume</h5>
                  <button type="button" className="btn-close" onClick={() => setShowVolumePopup(false)}></button>
                </div>
                <div className="modal-body">
                  <VolumeModal
                    onAddSuccess={fetchSymbols}
                    existingSymbols={new Set(userSymbols.map(s => s.symbol))}
                  />
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {showVolumeProfilePopup && (
        <>
          <div className="modal-backdrop show"></div>
          <div className="modal d-block" tabIndex={-1}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content">
                <div className="modal-header">
                  <h5 className="modal-title">Volume Profile</h5>
                  <button type="button" className="btn-close" onClick={() => setShowVolumeProfilePopup(false)}></button>
                </div>
                <div className="modal-body">
                  <VolumeProfileModal
                    onAddSuccess={fetchProfileSymbols}
                    existingSymbols={new Set(userProfileSymbols.map(s => s.symbol))}
                  />
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {showPositionSizingPopup && (
        <>
          <div className="modal-backdrop show"></div>
          <div className="modal d-block" tabIndex={-1}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content">
                <div className="modal-header">
                  <h5 className="modal-title">Position Sizing</h5>
                  <button type="button" className="btn-close" onClick={() => setShowPositionSizingPopup(false)}></button>
                </div>
                <div className="modal-body">
                  <PositionSizingModal />
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      <Tour steps={TOUR_STEPS} open={tourOpen} onClose={() => setTourOpen(false)} />
    </div>
  );
};

export default StockAlertPage;