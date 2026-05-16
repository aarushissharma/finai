import { useState } from 'react';
import Onboarding from './pages/Onboarding/Onboarding';
import Dashboard  from './pages/Dashboard/Dashboard';

// Agent pages
import BudgetAgent  from './pages/agents/BudgetAgent/BudgetAgent';
import BillsAgent   from './pages/agents/BillsAgent/BillsAgent';
import InvestAgent  from './pages/agents/InvestAgent/InvestAgent';
import GoalsAgent   from './pages/agents/GoalsAgent/GoalsAgent';
import ScamShield   from './pages/agents/ScamShield/ScamShield';
import Coach        from './pages/agents/Coach/Coach';

export default function App() {
  const [page,      setPage]      = useState('onboarding');
  const [userData,  setUserData]  = useState(null);
  const [agentData, setAgentData] = useState(null); // live backend payload

  // Called by Onboarding when complete
  // formAnswers = raw form data
  // liveData    = backend payload (null if API failed → falls back to fixtures)
  function handleOnboardingComplete(formAnswers, liveData) {
    setUserData(formAnswers);
    setAgentData(liveData);   // null = use fixtures, object = use live data
    setPage('dashboard');
  }

  function goTo(agentId, data) {
    if (data) setAgentData(data); // update if fresher data passed
    setPage(agentId);
  }

  const sharedProps = { userData, agentData, goBack: () => setPage('dashboard') };

  return (
    <>
      {page === 'onboarding' && (
        <Onboarding onComplete={handleOnboardingComplete} />
      )}
      {page === 'dashboard' && (
        <Dashboard {...sharedProps} goTo={goTo} />
      )}
      {page === 'budget' && <BudgetAgent  {...sharedProps} />}
      {page === 'bills'  && <BillsAgent   {...sharedProps} />}
      {page === 'invest' && <InvestAgent  {...sharedProps} />}
      {page === 'goals'  && <GoalsAgent   {...sharedProps} />}
      {page === 'scam'   && <ScamShield   {...sharedProps} />}
      {page === 'coach'  && <Coach        {...sharedProps} />}
    </>
  );
}