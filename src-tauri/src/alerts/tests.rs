use std::collections::HashMap;

use crate::feeds::quote::{Quote, Session};
use super::*;

#[test]
fn crosses_both_directions_including_exact_level() {
    assert!(crossed(Direction::Above, 100.0, Some(99.0), 100.0));
    assert!(crossed(Direction::Above, 100.0, Some(99.0), 105.0));
    assert!(crossed(Direction::Below, 100.0, Some(101.0), 100.0));
    assert!(crossed(Direction::Below, 100.0, Some(101.0), 95.0));
    assert!(!crossed(Direction::Above, 100.0, Some(101.0), 102.0));
    assert!(!crossed(Direction::Below, 100.0, Some(99.0), 98.0));
    assert!(!crossed(Direction::Above, 100.0, Some(105.0), 99.0));
    assert!(!crossed(Direction::Below, 100.0, Some(95.0), 101.0));
    assert!(!crossed(Direction::Above, 100.0, Some(100.0), 100.0));
}

#[test]
fn first_observation_and_invalid_prices_do_not_trigger() {
    assert!(!crossed(Direction::Above, 100.0, None, 110.0));
    assert!(!crossed(Direction::Below, 100.0, None, 90.0));
    for bad in [f64::NAN, f64::INFINITY, 0.0, -1.0] {
        assert!(!crossed(Direction::Above, 100.0, Some(99.0), bad));
        assert!(!crossed(Direction::Above, 100.0, Some(bad), 110.0));
        assert!(!crossed(Direction::Above, bad, Some(99.0), 110.0));
    }
}

#[test]
fn validates_and_normalizes_levels_and_symbols() {
    let (p, a) = (AlertKind::Price, Direction::Above);
    assert_eq!(validate(" btc-usd ", 0.001, p, a).unwrap(), "BTC-USD");
    assert_eq!(validate("^gspc", 5000.0, p, a).unwrap(), "^GSPC");
    assert!(validate("", 10.0, p, a).is_err());
    assert!(validate("AAPL/../", 10.0, p, a).is_err());
    for bad in [f64::NAN, f64::INFINITY, 0.0, -1.0] {
        assert!(validate("AAPL", bad, p, a).is_err());
    }
}

#[test]
fn percent_drops_must_be_under_100_and_messages_name_the_unit() {
    for kind in [AlertKind::DayPercent, AlertKind::ArmedPercent, AlertKind::TrailPercent] {
        assert!(validate("AAPL", 99.0, kind, Direction::Below).is_ok());
        assert!(validate("AAPL", 100.0, kind, Direction::Below).is_err());
        assert!(validate("AAPL", 250.0, kind, Direction::Above).is_ok());
        assert!(validate("AAPL", 0.0, kind, Direction::Above).unwrap_err().starts_with("Percent"));
    }
    assert!(validate("AAPL", 500.0, AlertKind::TrailAmount, Direction::Below).is_ok());
    assert!(validate("AAPL", 0.0, AlertKind::TrailAmount, Direction::Below).unwrap_err().starts_with("Amount"));
}

#[test]
fn old_json_alert_loads_as_one_shot_price_alert() {
    let a: PriceAlert = serde_json::from_str(
        r#"{"id":1,"symbol":"AAPL","direction":"above","level":250.0,"enabled":true,"triggered_at":null}"#,
    )
    .unwrap();
    assert_eq!(a.kind, AlertKind::Price);
    assert_eq!(a.reference, None);
    assert!(!a.recurring);
    assert_eq!(a.cooldown_mins, 15);
    assert!(!a.regular_only);
    assert_eq!(a.triggered_price, None);
}

#[test]
fn old_json_triggered_alert_keeps_time_and_has_no_price() {
    let a: PriceAlert = serde_json::from_str(
        r#"{"id":4,"symbol":"AAPL","direction":"below","level":150.0,"enabled":false,"triggered_at":1700000000,"kind":"price","recurring":false}"#,
    )
    .unwrap();
    assert_eq!(a.triggered_at, Some(1_700_000_000));
    assert_eq!(a.triggered_price, None);
    assert!(!a.enabled);
    let saved = serde_json::to_string(&PriceAlert { triggered_price: Some(149.5), ..a }).unwrap();
    let back: PriceAlert = serde_json::from_str(&saved).unwrap();
    assert_eq!(back.triggered_price, Some(149.5));
}

fn alert(id: u32, symbol: &str, enabled: bool) -> PriceAlert {
    PriceAlert {
        id,
        symbol: symbol.into(),
        direction: Direction::Above,
        level: 100.0,
        enabled,
        triggered_at: None,
        kind: AlertKind::Price,
        reference: None,
        recurring: false,
        cooldown_mins: 15,
        regular_only: false,
        triggered_price: None,
        snooze_until: None,
        expires_at: None,
        day_base: None,
    }
}

fn kind_alert(kind: AlertKind, direction: Direction, level: f64) -> PriceAlert {
    PriceAlert { kind, direction, level, ..alert(1, "AAPL", true) }
}

fn obs(p: f64) -> Observed {
    Observed { price: p, regular: p, prev_close: None, session: Session::Regular }
}

fn run(alerts: &mut [PriceAlert], prices: &mut HashMap<u32, f64>, o: Observed, now: i64) -> (bool, usize) {
    let mut sent = 0;
    let changed = evaluate(alerts, prices, "AAPL", &o, now, |_, _| {
        sent += 1;
        true
    });
    (changed, sent)
}

#[test]
fn fires_once_and_ignores_other_symbols_and_paused_alerts() {
    let mut alerts = vec![
        alert(1, "AAPL", true),
        alert(2, "MSFT", true),
        alert(3, "AAPL", false),
    ];
    let mut prices = HashMap::new();
    assert!(evaluate(
        &mut alerts,
        &mut prices,
        "AAPL",
        &obs(99.0),
        1,
        |_, _| panic!("baseline")
    ));
    let mut sent = Vec::new();
    assert!(evaluate(&mut alerts, &mut prices, "AAPL", &obs(101.0), 2, |a, _| {
        sent.push(a.id);
        true
    }));
    assert_eq!(sent, [1]);
    assert_eq!(alerts[0].triggered_at, Some(2));
    assert!(!alerts[0].enabled);
    assert!(alerts[1].enabled);
    assert_eq!(alerts[2].triggered_at, None);
    assert!(!evaluate(
        &mut alerts,
        &mut prices,
        "AAPL",
        &obs(102.0),
        3,
        |_, _| panic!("already triggered")
    ));
    // Rearming gets a new baseline, even if the price is already beyond the level.
    alerts[0].enabled = true;
    alerts[0].triggered_at = None;
    assert!(evaluate(
        &mut alerts,
        &mut prices,
        "AAPL",
        &obs(102.0),
        4,
        |_, _| panic!("rearm baseline")
    ));
    assert!(evaluate(&mut alerts, &mut prices, "AAPL", &obs(99.0), 5, |_, _| {
        true
    }));
    assert!(evaluate(&mut alerts, &mut prices, "AAPL", &obs(100.0), 6, |_, _| {
        true
    }));
}

#[test]
fn failed_dispatch_and_invalid_quotes_preserve_baseline_for_retry() {
    let mut alerts = vec![alert(1, "AAPL", true)];
    let mut prices = HashMap::from([(1, 99.0)]);
    assert!(!evaluate(
        &mut alerts,
        &mut prices,
        "AAPL",
        &obs(f64::NAN),
        1,
        |_, _| panic!("invalid")
    ));
    assert!(!evaluate(
        &mut alerts,
        &mut prices,
        "AAPL",
        &obs(101.0),
        2,
        |_, _| false
    ));
    assert!(alerts[0].enabled);
    assert_eq!(alerts[0].triggered_at, None);
    assert_eq!(prices[&1], 99.0);
    assert!(evaluate(&mut alerts, &mut prices, "AAPL", &obs(102.0), 3, |_, _| {
        true
    }));
    assert!(!prices.contains_key(&1));
}

#[test]
fn day_percent_uses_prev_close_in_both_directions() {
    let with_close = |p: f64| Observed { prev_close: Some(200.0), ..obs(p) };
    let mut down = vec![kind_alert(AlertKind::DayPercent, Direction::Below, 5.0)];
    let mut prices = HashMap::new();
    assert_eq!(run(&mut down, &mut prices, with_close(195.0), 1), (true, 0));
    assert_eq!(run(&mut down, &mut prices, with_close(190.5), 2), (false, 0));
    assert_eq!(run(&mut down, &mut prices, with_close(189.0), 3), (true, 1));
    assert!(!down[0].enabled);

    let mut up = vec![kind_alert(AlertKind::DayPercent, Direction::Above, 5.0)];
    let mut prices = HashMap::new();
    assert_eq!(run(&mut up, &mut prices, with_close(205.0), 1), (true, 0));
    assert_eq!(run(&mut up, &mut prices, with_close(211.0), 2), (true, 1));
}

#[test]
fn day_percent_without_prev_close_is_skipped_and_leaves_baseline() {
    let mut alerts = vec![kind_alert(AlertKind::DayPercent, Direction::Below, 5.0)];
    let mut prices = HashMap::new();
    assert_eq!(run(&mut alerts, &mut prices, obs(150.0), 1), (false, 0));
    assert!(prices.is_empty());
    prices.insert(1, 195.0);
    assert_eq!(run(&mut alerts, &mut prices, obs(150.0), 2), (false, 0));
    assert_eq!(prices[&1], 195.0);
    assert!(alerts[0].enabled);
}

#[test]
fn armed_percent_sets_reference_then_fires() {
    let mut alerts = vec![kind_alert(AlertKind::ArmedPercent, Direction::Above, 5.0)];
    let mut prices = HashMap::new();
    assert_eq!(run(&mut alerts, &mut prices, obs(100.0), 1), (true, 0));
    assert_eq!(alerts[0].reference, Some(100.0));
    assert_eq!(run(&mut alerts, &mut prices, obs(104.0), 2), (false, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(106.0), 3), (true, 1));
    assert!(!alerts[0].enabled);
}

#[test]
fn trailing_follows_new_high_then_fires_on_the_fall() {
    for (kind, level, drop_ok, drop_fire) in [
        (AlertKind::TrailPercent, 10.0, 109.0, 107.0),
        (AlertKind::TrailAmount, 12.0, 109.0, 107.0),
    ] {
        let mut alerts = vec![kind_alert(kind, Direction::Below, level)];
        let mut prices = HashMap::new();
        assert_eq!(run(&mut alerts, &mut prices, obs(100.0), 1), (true, 0));
        assert_eq!(run(&mut alerts, &mut prices, obs(120.0), 2), (true, 0));
        assert_eq!(alerts[0].reference, Some(120.0));
        assert_eq!(run(&mut alerts, &mut prices, obs(drop_ok), 3), (false, 0));
        assert_eq!(alerts[0].reference, Some(120.0));
        assert_eq!(run(&mut alerts, &mut prices, obs(drop_fire), 4), (true, 1));
        assert!(!alerts[0].enabled);
    }
}

#[test]
fn trailing_above_follows_new_low() {
    let mut alerts = vec![kind_alert(AlertKind::TrailAmount, Direction::Above, 8.0)];
    let mut prices = HashMap::new();
    assert_eq!(run(&mut alerts, &mut prices, obs(100.0), 1), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(80.0), 2), (true, 0));
    assert_eq!(alerts[0].reference, Some(80.0));
    assert_eq!(run(&mut alerts, &mut prices, obs(87.0), 3), (false, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(88.5), 4), (true, 1));
}

#[test]
fn stop_breached_across_restart_fires_on_first_observation() {
    let mut alerts = vec![PriceAlert {
        reference: Some(120.0),
        ..kind_alert(AlertKind::TrailAmount, Direction::Below, 5.0)
    }];
    let mut prices = HashMap::new();
    assert_eq!(run(&mut alerts, &mut prices, obs(100.0), 1), (true, 1));
}

#[test]
fn level_crossed_while_closed_fires_once_after_restart() {
    for kind in [AlertKind::Price, AlertKind::DayPercent] {
        let level = if kind == AlertKind::Price { 105.0 } else { 5.0 };
        let mut alerts = vec![kind_alert(kind, Direction::Above, level)];
        let day = |p: f64| Observed { prev_close: Some(100.0), ..obs(p) };
        assert_eq!(run(&mut alerts, &mut HashMap::new(), day(101.0), 1), (true, 0));
        let mut prices = HashMap::new();
        assert_eq!(run(&mut alerts, &mut prices, day(107.0), 2), (true, 1));
        assert_eq!(run(&mut alerts, &mut prices, day(108.0), 3), (false, 0));
    }
}

#[test]
fn saved_side_of_the_level_follows_the_price_without_a_save_per_quote() {
    let mut alerts = vec![PriceAlert { recurring: true, cooldown_mins: 0, ..kind_alert(AlertKind::Price, Direction::Above, 105.0) }];
    let mut prices = HashMap::new();
    assert!(run(&mut alerts, &mut prices, obs(110.0), 1).0);
    assert_eq!(run(&mut alerts, &mut prices, obs(111.0), 2), (false, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(100.0), 3), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 4), (false, 0));
    assert_eq!(run(&mut alerts, &mut HashMap::new(), obs(106.0), 5), (true, 1));
    assert_eq!(run(&mut alerts, &mut HashMap::new(), obs(107.0), 6), (false, 0));
}

#[test]
fn moved_snoozed_or_imported_alerts_do_not_fire_from_an_old_price() {
    let old = PriceAlert { reference: Some(90.0), ..kind_alert(AlertKind::Price, Direction::Above, 110.0) };
    let mut moved = vec![old.clone()];
    update(&mut moved, old.id, 100.0, Direction::Above).unwrap();
    assert_eq!(run(&mut moved, &mut HashMap::new(), obs(105.0), 1).1, 0);
    let mut snoozed = vec![PriceAlert { snooze_until: Some(10), ..old.clone() }];
    run(&mut snoozed, &mut HashMap::new(), obs(105.0), 1);
    assert_eq!(run(&mut snoozed, &mut HashMap::new(), obs(115.0), 11).1, 0);
    let mut imported = vec![old];
    forget_baselines(&mut imported);
    assert_eq!(run(&mut imported, &mut HashMap::new(), obs(115.0), 1).1, 0);
}

#[test]
fn a_stop_that_keeps_falling_through_the_cooldown_fires_after_it() {
    let mut alerts = vec![PriceAlert { recurring: true, cooldown_mins: 1, ..kind_alert(AlertKind::TrailPercent, Direction::Below, 5.0) }];
    let mut prices = HashMap::new();
    run(&mut alerts, &mut prices, obs(100.0), 0);
    assert_eq!(run(&mut alerts, &mut prices, obs(95.0), 10).1, 1);
    assert_eq!(run(&mut alerts, &mut prices, obs(90.0), 20).1, 0);
    assert_eq!(run(&mut alerts, &mut prices, obs(88.0), 80).1, 1);
}

#[test]
fn a_clock_set_back_does_not_silence_a_recurring_alert() {
    let mut alerts = vec![PriceAlert { recurring: true, cooldown_mins: 15, triggered_at: Some(1_000_000), ..alert(1, "AAPL", true) }];
    let mut prices = HashMap::from([(1, 99.0)]);
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 10).1, 1);
}

#[test]
fn before_the_open_yesterdays_close_is_the_last_regular_price() {
    let chart = crate::feeds::quote::parse_chart(include_bytes!("../../../fixtures/chart-1d-post.json"), "1d", "5m").unwrap();
    let q = Quote { session: Session::Pre, price: 110.0, prev_close: Some(100.0), ..crate::feeds::quote::quote_from(&chart, 0) };
    assert_eq!(Observed::new(&q).prev_close, Some(110.0));
    assert_eq!(Observed::new(&Quote { session: Session::Post, ..q }).prev_close, Some(100.0));
}

#[test]
fn recurring_stays_enabled_and_needs_a_recross() {
    let mut alerts = vec![PriceAlert { recurring: true, cooldown_mins: 0, ..alert(1, "AAPL", true) }];
    let mut prices = HashMap::new();
    assert_eq!(run(&mut alerts, &mut prices, obs(99.0), 1), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 2), (true, 1));
    assert!(alerts[0].enabled);
    assert_eq!(alerts[0].triggered_at, Some(2));
    assert_eq!(run(&mut alerts, &mut prices, obs(102.0), 3), (false, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(99.0), 4), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 5), (true, 1));
    assert_eq!(alerts[0].triggered_at, Some(5));
}

#[test]
fn recurring_trailing_resets_reference_after_firing() {
    let mut alerts = vec![PriceAlert {
        recurring: true,
        cooldown_mins: 0,
        reference: Some(120.0),
        ..kind_alert(AlertKind::TrailAmount, Direction::Below, 5.0)
    }];
    let mut prices = HashMap::from([(1, 118.0)]);
    assert_eq!(run(&mut alerts, &mut prices, obs(114.0), 1), (true, 1));
    assert_eq!(alerts[0].reference, Some(114.0));
    assert_eq!(run(&mut alerts, &mut prices, obs(110.0), 2), (false, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(108.0), 3), (true, 1));
}

#[test]
fn cooldown_suppresses_within_window_and_allows_after() {
    let mut alerts = vec![PriceAlert { recurring: true, cooldown_mins: 1, ..alert(1, "AAPL", true) }];
    let mut prices = HashMap::new();
    run(&mut alerts, &mut prices, obs(99.0), 1000);
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 1010), (true, 1));
    assert_eq!(run(&mut alerts, &mut prices, obs(99.0), 1020), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 1030), (true, 0));
    assert_eq!(prices[&1], 101.0);
    assert_eq!(alerts[0].triggered_at, Some(1010));
    assert_eq!(run(&mut alerts, &mut prices, obs(99.0), 1040), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 1070), (true, 1));
}

#[test]
fn regular_only_skips_outside_regular_and_uses_regular_price() {
    let mut alerts = vec![PriceAlert { regular_only: true, ..alert(1, "AAPL", true) }];
    let mut prices = HashMap::new();
    let pre = Observed { price: 105.0, regular: 99.0, prev_close: None, session: Session::Pre };
    assert_eq!(run(&mut alerts, &mut prices, pre, 1), (false, 0));
    assert!(prices.is_empty());
    let open = |regular: f64| Observed { price: 90.0, regular, prev_close: None, session: Session::Regular };
    assert_eq!(run(&mut alerts, &mut prices, open(99.0), 2), (true, 0));
    assert_eq!(prices[&1], 99.0);
    assert_eq!(run(&mut alerts, &mut prices, open(101.0), 3), (true, 1));
}

#[test]
fn failed_notify_keeps_baseline_and_reference() {
    let mut alerts = vec![PriceAlert {
        reference: Some(120.0),
        ..kind_alert(AlertKind::TrailAmount, Direction::Below, 5.0)
    }];
    let mut prices = HashMap::from([(1, 116.0)]);
    assert!(!evaluate(&mut alerts, &mut prices, "AAPL", &obs(114.0), 1, |_, _| false));
    assert_eq!(alerts[0].reference, Some(120.0));
    assert_eq!(prices[&1], 116.0);
    assert!(alerts[0].enabled);
    assert_eq!(run(&mut alerts, &mut prices, obs(113.0), 2), (true, 1));
}

#[test]
fn notification_text_describes_the_kind() {
    let day = kind_alert(AlertKind::DayPercent, Direction::Below, 5.0);
    assert_eq!(describe(&day, "AAPL", 188.2, "USD"), "AAPL is 188.2000 USD, down 5% from yesterday's close.");
    let trail = PriceAlert { reference: Some(198.1), ..kind_alert(AlertKind::TrailPercent, Direction::Below, 5.0) };
    assert_eq!(describe(&trail, "AAPL", 188.2, "USD"), "AAPL is 188.2000 USD, 5% below its 198.1000 high.");
    let tiny = PriceAlert { level: 0.0000125, ..kind_alert(AlertKind::Price, Direction::Above, 1.0) };
    assert_eq!(describe(&tiny, "SHIB-USD", 0.0000126, "USD"), "SHIB-USD is 0.00001260 USD, at or above your 0.00001250 alert.");
}

#[test]
fn firing_records_trigger_price_and_time() {
    let mut alerts = vec![alert(1, "AAPL", true)];
    let mut prices = HashMap::new();
    run(&mut alerts, &mut prices, obs(99.0), 1);
    assert_eq!(run(&mut alerts, &mut prices, obs(101.5), 50), (true, 1));
    assert_eq!(alerts[0].triggered_at, Some(50));
    assert_eq!(alerts[0].triggered_price, Some(101.5));
}

#[test]
fn failed_dispatch_records_no_trigger() {
    let mut alerts = vec![alert(1, "AAPL", true)];
    let mut prices = HashMap::from([(1, 99.0)]);
    assert!(!evaluate(&mut alerts, &mut prices, "AAPL", &obs(101.0), 2, |_, _| false));
    assert_eq!(alerts[0].triggered_at, None);
    assert_eq!(alerts[0].triggered_price, None);
}

#[test]
fn recurring_refire_replaces_trigger_price() {
    let mut alerts = vec![PriceAlert { recurring: true, cooldown_mins: 0, ..alert(1, "AAPL", true) }];
    let mut prices = HashMap::new();
    run(&mut alerts, &mut prices, obs(99.0), 1);
    run(&mut alerts, &mut prices, obs(101.0), 2);
    assert_eq!(alerts[0].triggered_price, Some(101.0));
    run(&mut alerts, &mut prices, obs(99.0), 3);
    run(&mut alerts, &mut prices, obs(104.0), 4);
    assert_eq!((alerts[0].triggered_at, alerts[0].triggered_price), (Some(4), Some(104.0)));
}

#[test]
fn rearming_clears_trigger_details_but_pausing_keeps_them() {
    let mut alerts = vec![PriceAlert { recurring: true, triggered_at: Some(5), triggered_price: Some(101.0), ..alert(1, "AAPL", true) }];
    set_enabled(&mut alerts, 1, false).unwrap();
    assert!(!alerts[0].enabled);
    assert_eq!((alerts[0].triggered_at, alerts[0].triggered_price), (Some(5), Some(101.0)));
    set_enabled(&mut alerts, 1, true).unwrap();
    assert!(alerts[0].enabled);
    assert_eq!((alerts[0].triggered_at, alerts[0].triggered_price), (None, None));
    assert!(set_enabled(&mut alerts, 9, true).is_err());
}

#[test]
fn paused_alert_never_fires_even_when_price_crosses() {
    let mut alerts = vec![alert(1, "AAPL", true)];
    let mut prices = HashMap::new();
    run(&mut alerts, &mut prices, obs(99.0), 1);
    set_enabled(&mut alerts, 1, false).unwrap();
    for (now, p) in [(2, 101.0), (3, 90.0), (4, 150.0)] {
        assert!(!evaluate(&mut alerts, &mut prices, "AAPL", &obs(p), now, |_, _| panic!("paused alert fired")));
    }
    assert_eq!((alerts[0].triggered_at, alerts[0].triggered_price), (None, None));
    assert!(!alerts[0].enabled);
}

#[test]
fn paused_recurring_and_trailing_alerts_never_fire() {
    let mut alerts = vec![
        PriceAlert { recurring: true, cooldown_mins: 0, ..alert(1, "AAPL", true) },
        PriceAlert { reference: Some(120.0), id: 2, ..kind_alert(AlertKind::TrailAmount, Direction::Below, 5.0) },
    ];
    let mut prices = HashMap::from([(1, 99.0), (2, 118.0)]);
    set_enabled(&mut alerts, 1, false).unwrap();
    set_enabled(&mut alerts, 2, false).unwrap();
    assert!(!evaluate(&mut alerts, &mut prices, "AAPL", &obs(101.0), 1, |_, _| panic!("paused fired")));
    assert!(!evaluate(&mut alerts, &mut prices, "AAPL", &obs(100.0), 2, |_, _| panic!("paused fired")));
    assert_eq!(alerts[1].reference, Some(120.0));
}

#[test]
fn resumed_alert_needs_a_fresh_baseline_before_firing() {
    let mut alerts = vec![alert(1, "AAPL", true)];
    let mut prices = HashMap::new();
    run(&mut alerts, &mut prices, obs(99.0), 1);
    set_enabled(&mut alerts, 1, false).unwrap();
    prices.remove(&1);
    set_enabled(&mut alerts, 1, true).unwrap();
    assert_eq!(run(&mut alerts, &mut prices, obs(120.0), 2), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(99.0), 3), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 4), (true, 1));
}

#[test]
fn update_changes_level_and_direction_and_keeps_state() {
    let mut alerts = vec![PriceAlert { enabled: false, triggered_at: Some(7), triggered_price: Some(101.0), ..alert(1, "AAPL", true) }];
    update(&mut alerts, 1, 120.5, Direction::Below).unwrap();
    assert_eq!((alerts[0].level, alerts[0].direction), (120.5, Direction::Below));
    assert!(!alerts[0].enabled);
    assert_eq!((alerts[0].triggered_at, alerts[0].triggered_price), (Some(7), Some(101.0)));
    assert_eq!(alerts[0].symbol, "AAPL");
}

#[test]
fn update_validates_like_add_and_reports_missing_alerts() {
    let mut alerts = vec![alert(1, "AAPL", true), kind_alert(AlertKind::DayPercent, Direction::Above, 5.0)];
    alerts[1].id = 2;
    for bad in [f64::NAN, f64::INFINITY, 0.0, -3.0] {
        assert!(update(&mut alerts, 1, bad, Direction::Above).is_err());
    }
    assert!(update(&mut alerts, 2, 100.0, Direction::Below).is_err());
    assert!(update(&mut alerts, 2, 99.0, Direction::Below).is_ok());
    assert_eq!(update(&mut alerts, 9, 10.0, Direction::Above).unwrap_err(), "Alert no longer exists.");
    assert_eq!(alerts[0].level, 100.0);
}

#[test]
fn update_rejects_a_twin_but_allows_saving_unchanged_values() {
    let mut alerts = vec![alert(1, "AAPL", true), PriceAlert { level: 110.0, ..alert(2, "AAPL", true) }, alert(3, "AAPL", false)];
    assert!(update(&mut alerts, 2, 100.0, Direction::Above).is_err());
    assert_eq!(alerts[1].level, 110.0);
    assert!(update(&mut alerts, 1, 100.0, Direction::Above).is_ok());
    assert!(update(&mut alerts, 1, 100.0, Direction::Below).is_ok());
    alerts.push(alert(4, "MSFT", true));
    assert!(update(&mut alerts, 4, 110.0, Direction::Above).is_ok());
}

#[test]
fn update_resets_trailing_reference_only_when_direction_changes() {
    let mut alerts = vec![PriceAlert { reference: Some(120.0), ..kind_alert(AlertKind::TrailAmount, Direction::Below, 5.0) }];
    update(&mut alerts, 1, 8.0, Direction::Below).unwrap();
    assert_eq!(alerts[0].reference, Some(120.0));
    update(&mut alerts, 1, 8.0, Direction::Above).unwrap();
    assert_eq!(alerts[0].reference, None);
    let mut plain = vec![PriceAlert { reference: Some(1.0), ..alert(1, "AAPL", true) }];
    update(&mut plain, 1, 100.0, Direction::Below).unwrap();
    assert_eq!(plain[0].reference, None);
}

#[test]
fn edited_level_applies_to_the_next_crossing() {
    let mut alerts = vec![alert(1, "AAPL", true)];
    let mut prices = HashMap::new();
    run(&mut alerts, &mut prices, obs(99.0), 1);
    update(&mut alerts, 1, 105.0, Direction::Above).unwrap();
    prices.remove(&1);
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 2), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(105.0), 3), (true, 1));
}

#[test]
fn duplicate_creates_a_paused_copy_right_after_the_original() {
    let mut alerts = vec![
        PriceAlert {
            recurring: true,
            cooldown_mins: 30,
            regular_only: true,
            triggered_at: Some(9),
            triggered_price: Some(101.0),
            reference: Some(98.0),
            ..alert(1, "AAPL", true)
        },
        alert(5, "MSFT", true),
    ];
    duplicate(&mut alerts, 1).unwrap();
    assert_eq!(alerts.iter().map(|a| a.id).collect::<Vec<_>>(), [1, 6, 5]);
    let copy = &alerts[1];
    assert_eq!((copy.symbol.as_str(), copy.level, copy.direction, copy.kind), ("AAPL", 100.0, Direction::Above, AlertKind::Price));
    assert!(copy.recurring && copy.regular_only);
    assert_eq!(copy.cooldown_mins, 30);
    assert!(!copy.enabled);
    assert_eq!((copy.triggered_at, copy.triggered_price, copy.reference), (None, None, None));
    assert!(alerts[0].enabled);
    assert_eq!(alerts[0].triggered_at, Some(9));
}

#[test]
fn duplicate_never_fires_and_respects_limits() {
    let mut alerts = vec![alert(1, "AAPL", true)];
    duplicate(&mut alerts, 1).unwrap();
    let mut prices = HashMap::new();
    let mut sent = Vec::new();
    for (now, p) in [(1, 99.0), (2, 101.0)] {
        evaluate(&mut alerts, &mut prices, "AAPL", &obs(p), now, |a, _| {
            sent.push(a.id);
            true
        });
    }
    assert_eq!(sent, [1]);
    assert_eq!(alerts[1].triggered_at, None);
    assert_eq!(duplicate(&mut alerts, 9).unwrap_err(), "Alert no longer exists.");
    let mut full: Vec<_> = (1..=MAX_ALERTS as u32).map(|i| alert(i, "AAPL", true)).collect();
    assert!(duplicate(&mut full, 1).is_err());
    assert_eq!(full.len(), MAX_ALERTS);
}

#[test]
fn add_rejects_twins_and_full_lists() {
    let mut alerts = Vec::new();
    let add_one = |alerts: &mut Vec<PriceAlert>, level| add(alerts, "AAPL".into(), AlertKind::Price, Direction::Above, level, false, 15, false, None);
    add_one(&mut alerts, 100.0).unwrap();
    assert!(add_one(&mut alerts, 100.0).is_err());
    add_one(&mut alerts, 101.0).unwrap();
    assert_eq!(alerts.iter().map(|a| a.id).collect::<Vec<_>>(), [1, 2]);
    assert!(alerts.iter().all(|a| a.enabled && a.triggered_price.is_none()));
    let mut full: Vec<_> = (1..=MAX_ALERTS as u32).map(|i| alert(i, "AAPL", true)).collect();
    assert!(add_one(&mut full, 7.0).is_err());
}

#[test]
fn old_json_alert_has_no_snooze_or_expiry() {
    let a: PriceAlert = serde_json::from_str(
        r#"{"id":1,"symbol":"AAPL","direction":"above","level":250.0,"enabled":true,"triggered_at":null}"#,
    )
    .unwrap();
    assert_eq!((a.snooze_until, a.expires_at), (None, None));
}

#[test]
fn event_kinds_validate_their_own_levels() {
    let d = Direction::Above;
    assert!(validate("AAPL", 0.0, AlertKind::News, d).is_ok());
    assert!(validate("AAPL", 0.0, AlertKind::MarketOpen, d).is_ok());
    assert!(validate("AAPL", 0.0, AlertKind::EarningsDays, d).is_ok());
    assert!(validate("AAPL", 7.0, AlertKind::DividendDays, d).is_ok());
    assert!(validate("AAPL", 1.5, AlertKind::EarningsDays, d).is_err());
    assert!(validate("AAPL", 366.0, AlertKind::EarningsDays, d).is_err());
    assert!(validate("AAPL", 2.5, AlertKind::RelVolume, d).is_ok());
    assert!(validate("AAPL", 0.0, AlertKind::RelVolume, d).unwrap_err().starts_with("Relative volume"));
    assert!(validate("", 0.0, AlertKind::News, d).is_err());
}

#[test]
fn event_alerts_are_not_price_alerts() {
    let mut alerts = vec![kind_alert(AlertKind::RelVolume, Direction::Above, 2.0)];
    let mut prices = HashMap::new();
    assert_eq!(run(&mut alerts, &mut prices, obs(99.0), 1), (false, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 2), (false, 0));
    assert!(prices.is_empty());
}

#[test]
fn add_limits_recurrence_and_session_to_what_applies() {
    let mut alerts = Vec::new();
    add(&mut alerts, "AAPL".into(), AlertKind::EarningsDays, Direction::Above, 3.0, true, 15, true, Some(99)).unwrap();
    assert!(!alerts[0].recurring && !alerts[0].regular_only);
    assert_eq!(alerts[0].expires_at, Some(99));
    add(&mut alerts, "AAPL".into(), AlertKind::News, Direction::Above, 0.0, true, 15, false, None).unwrap();
    assert!(alerts[1].recurring);
}

#[test]
fn snoozed_alert_stays_quiet_and_needs_a_fresh_baseline() {
    let mut alerts = vec![alert(1, "AAPL", true)];
    let mut prices = HashMap::new();
    run(&mut alerts, &mut prices, obs(99.0), 1);
    snooze(&mut alerts, 1, Some(100)).unwrap();
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 50), (false, 0));
    assert!(prices.is_empty());
    assert_eq!(run(&mut alerts, &mut prices, obs(102.0), 100), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(99.0), 101), (true, 0));
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 102), (true, 1));
    assert!(snooze(&mut alerts, 9, None).is_err());
}

#[test]
fn a_level_crossed_while_snoozed_and_closed_does_not_fire_later() {
    let mut alerts = vec![alert(1, "AAPL", true)];
    run(&mut alerts, &mut HashMap::new(), obs(99.0), 1);
    snooze(&mut alerts, 1, Some(100)).unwrap();
    assert_eq!(run(&mut alerts, &mut HashMap::new(), obs(105.0), 200).1, 0);
}

#[test]
fn a_snoozed_trailing_stop_keeps_following_the_price() {
    for (direction, path, last) in [(Direction::Below, [100.0, 120.0, 118.0], 110.0), (Direction::Above, [100.0, 80.0, 82.0], 90.0)] {
        let mut alerts = vec![kind_alert(AlertKind::TrailPercent, direction, 5.0)];
        let mut prices = HashMap::new();
        run(&mut alerts, &mut prices, obs(path[0]), 1);
        snooze(&mut alerts, 1, Some(100)).unwrap();
        assert_eq!(run(&mut alerts, &mut prices, obs(path[1]), 50), (true, 0));
        assert_eq!(run(&mut alerts, &mut prices, obs(path[2]), 60), (false, 0));
        assert_eq!(alerts[0].reference, Some(path[1]));
        assert_eq!(run(&mut alerts, &mut prices, obs(path[2]), 101).1, 0);
        assert_eq!(run(&mut alerts, &mut prices, obs(last), 102).1, 1);
    }
}

#[test]
fn day_percent_measures_a_new_day_from_its_own_close() {
    let day = |p: f64, close: f64| Observed { prev_close: Some(close), ..obs(p) };
    let mut alerts = vec![kind_alert(AlertKind::DayPercent, Direction::Above, 5.0)];
    run(&mut alerts, &mut HashMap::new(), day(101.0, 100.0), 1);
    assert_eq!(run(&mut alerts, &mut HashMap::new(), day(85.0, 80.0), 2).1, 1);
    let mut recurring = vec![PriceAlert { recurring: true, cooldown_mins: 0, ..kind_alert(AlertKind::DayPercent, Direction::Above, 5.0) }];
    run(&mut recurring, &mut HashMap::new(), day(101.0, 100.0), 1);
    assert_eq!(run(&mut recurring, &mut HashMap::new(), day(107.0, 100.0), 2).1, 1);
    assert_eq!(run(&mut recurring, &mut HashMap::new(), day(108.0, 100.0), 3), (false, 0));
}

#[test]
fn expired_alerts_stop_and_do_not_fire() {
    let mut alerts = vec![PriceAlert { expires_at: Some(10), ..alert(1, "AAPL", true) }];
    let mut prices = HashMap::from([(1, 99.0)]);
    assert_eq!(run(&mut alerts, &mut prices, obs(101.0), 10), (false, 0));
    assert!(!expire(&mut alerts, 9));
    assert!(expire(&mut alerts, 10));
    assert!(!alerts[0].enabled);
    assert_eq!(alerts[0].triggered_at, None);
    assert!(!expire(&mut alerts, 11));
}

#[test]
fn rearming_clears_snooze_and_a_past_expiry_only() {
    let mut alerts = vec![
        PriceAlert { enabled: false, snooze_until: Some(5), expires_at: Some(1), ..alert(1, "AAPL", true) },
        PriceAlert { enabled: false, expires_at: Some(i64::MAX), ..alert(2, "AAPL", true) },
    ];
    set_enabled(&mut alerts, 1, true).unwrap();
    set_enabled(&mut alerts, 2, true).unwrap();
    assert_eq!((alerts[0].snooze_until, alerts[0].expires_at), (None, None));
    assert_eq!(alerts[1].expires_at, Some(i64::MAX));
}
