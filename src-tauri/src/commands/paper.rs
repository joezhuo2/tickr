use std::sync::Arc;

use tauri::State;

use crate::paper::practice::{PracticeRun, PracticeRuns};
use crate::paper::{Costs as PaperCosts, PaperAccount};
use crate::state::{lock, Shared};

fn store_paper(shared: &Shared, account: PaperAccount) -> Result<PaperAccount, String> {
    crate::paper::update(shared, |s| s.save_account(account))
}

#[tauri::command]
pub fn get_paper(shared: State<'_, Arc<Shared>>) -> PaperAccount {
    lock(&shared.paper).active_account().clone()
}

#[tauri::command]
pub fn save_paper(shared: State<'_, Arc<Shared>>, account: PaperAccount) -> Result<PaperAccount, String> {
    store_paper(&shared, account)
}

#[tauri::command]
pub fn reset_paper(shared: State<'_, Arc<Shared>>, id: u64, rev: u64, starting_cash: f64, costs: Option<PaperCosts>) -> Result<PaperAccount, String> {
    crate::paper::update(&shared, |s| s.reset(id, rev, starting_cash, costs))
}

fn store_practice(shared: &Shared, edit: impl FnOnce(&PracticeRuns) -> Result<PracticeRuns, String>) -> Result<Vec<PracticeRun>, String> {
    let mut current = lock(&shared.practice);
    let next = edit(&current)?;
    next.save(&shared.practice_path).map_err(|e| format!("Could not save practice runs: {e}"))?;
    *current = next;
    Ok(current.runs.clone())
}

#[tauri::command]
pub fn practice_runs(shared: State<'_, Arc<Shared>>) -> Vec<PracticeRun> {
    lock(&shared.practice).runs.clone()
}

#[tauri::command]
pub fn save_practice_run(shared: State<'_, Arc<Shared>>, run: PracticeRun) -> Result<Vec<PracticeRun>, String> {
    store_practice(&shared, |runs| runs.upsert(run))
}

#[tauri::command]
pub fn delete_practice_run(shared: State<'_, Arc<Shared>>, id: u64) -> Result<Vec<PracticeRun>, String> {
    store_practice(&shared, |runs| Ok(PracticeRuns { runs: runs.runs.iter().filter(|r| r.id != id).cloned().collect() }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paper_account_saves_to_its_own_file_and_rejections_change_nothing() {
        let dir = tempfile::tempdir().unwrap();
        let shared = Shared::new(dir.path().join("settings.json"), Default::default());
        assert_eq!(*lock(&shared.paper), crate::paper::PaperStore::default());
        let mut account = PaperAccount::new(25_000.0, PaperCosts { commission: 1.0, commission_bps: 0.0, slippage_bps: 5.0 });
        account.cash = 24_000.0;
        let saved = store_paper(&shared, account.clone()).unwrap();
        assert_eq!(saved, PaperAccount { rev: saved.rev, ..account });
        let account = saved;
        assert_eq!(crate::paper::PaperStore::load(&dir.path().join("paper.json")).accounts, vec![account.clone()]);
        let mut bad = account.clone();
        bad.cash = f64::NAN;
        assert!(store_paper(&shared, bad).is_err());
        assert_eq!(lock(&shared.paper).active_account(), &account);
        assert_eq!(crate::paper::PaperStore::load(&shared.paper_path).active_account(), &account);
        assert!(store_paper(&shared, PaperAccount::new(1.0, account.costs)).is_err());
        let costs = account.costs;
        let reset = crate::paper::update(&shared, |s| s.reset(1, account.rev, 50_000.0, None)).unwrap();
        assert_eq!(reset.cash, 50_000.0);
        assert_eq!(reset.costs, costs);
        let reloaded = Shared::new(dir.path().join("settings.json"), Default::default());
        assert_eq!(lock(&reloaded.paper).active_account().cash, 50_000.0);
        let blocker = dir.path().join("file");
        std::fs::write(&blocker, "not a directory").unwrap();
        let shared = Shared::new(blocker.join("settings.json"), Default::default());
        assert!(store_paper(&shared, account).is_err());
        assert_eq!(*lock(&shared.paper), crate::paper::PaperStore::default());
    }
}
