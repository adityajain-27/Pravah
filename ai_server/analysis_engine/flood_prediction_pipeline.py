#!/usr/bin/env python3
"""
flood_prediction_pipeline.py
============================
Flood risk prediction MVP for Assam road segments.

Pipeline:
1. Load road segments from PostgreSQL
2. Load/aggregate time-series weather observations (3h, 6h, 24h, 72h)
3. Load historical flood labels (MUST use real spatial/event data)
4. Engineer features
5. Train XGBoost model (with class imbalance handling)
6. Validate (Time/event-based split)
7. Predict current 24h risk
8. Write to `risk_scores` and update `segment_state.predicted_risk_24h`
"""

import argparse
import json
import logging
import math
import os
from datetime import datetime, timedelta, timezone
from typing import Optional, Tuple

import pandas as pd
import numpy as np
try:
    import xgboost as xgb
except ImportError:
    xgb = None
try:
    from sklearn.metrics import precision_score, recall_score, f1_score, roc_auc_score
    from sklearn.model_selection import train_test_split
except ImportError:
    precision_score = recall_score = f1_score = roc_auc_score = train_test_split = None
try:
    from imd_weather import fetch_normalized_observations, insert_observations
except ImportError:
    try:
        from .imd_weather import fetch_normalized_observations, insert_observations
    except ImportError:
        fetch_normalized_observations = insert_observations = None

# Optional DB imports
try:
    import psycopg2
    import psycopg2.extras
except ImportError:
    psycopg2 = None

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)

RISK_LEVELS = ('LOW', 'INTERMEDIATE', 'HIGH', 'SEVERE')
MODEL_FEATURES = [
    'length_m', 'gsi_susceptibility', 'avg_slope', 'highway_encoded',
    'surface_encoded', 'rain_3h', 'rain_6h', 'rain_24h', 'rain_72h',
    'forecast_rain_24h', 'month', 'day_of_year', 'is_monsoon',
]
TARGET_DISRUPTION_TYPES = ('flood', 'landslide', 'road_damage', 'bridge_damage', 'congestion')
STATE_NAMES = (
    'Assam', 'Arunachal Pradesh', 'Meghalaya', 'Manipur',
    'Mizoram', 'Nagaland', 'Tripura', 'Sikkim',
)
REAL_MODEL_PATH = os.path.join(
    os.path.dirname(os.path.abspath(__file__)),
    'real_data_validation',
    'real_flood_model.json',
)

try:
    from dotenv import load_dotenv
    _CUR_DIR = os.path.dirname(os.path.abspath(__file__))
    load_dotenv(os.path.join(_CUR_DIR, ".env"))
    load_dotenv(os.path.join(os.path.dirname(_CUR_DIR), ".env"))
    load_dotenv()
except ImportError:
    pass

def get_db_connection():
    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        raise RuntimeError("DATABASE_URL NOT AVAILABLE — CODE IMPLEMENTED, RUNTIME DB EXECUTION PENDING")
    if psycopg2 is None:
        raise RuntimeError("psycopg2 is not installed; database execution cannot start.")
    # Strip Prisma query parameter (?schema=public) which psycopg2 rejects
    if "?" in db_url:
        db_url = db_url.split("?")[0]
    db_url = db_url.replace("@localhost:", "@127.0.0.1:")
    try:
        return psycopg2.connect(db_url)
    except Exception as error:
        raise RuntimeError(f"Database connection failed: {error}") from error



def load_road_segments(conn, synthetic_dir=None, limit: Optional[int] = None) -> pd.DataFrame:
    """Load road segments from DB or synthetic CSV."""
    if synthetic_dir:
        logger.info("Loading SYNTHETIC road segments...")
        return pd.read_csv(os.path.join(synthetic_dir, 'synthetic_road_segments.csv'))

    limit_clause = f"LIMIT {limit}" if limit else ""
    query = f"""
        SELECT 
            r.segment_id, 
            r.zone_id, 
            COALESCE(z.name, 'Assam') AS state,
            r.highway, 
            r.surface, 
            r.length_m, 
            COALESCE(r.gsi_susceptibility, 0.0) AS gsi_susceptibility, 
            COALESCE(r.avg_slope, 0.0) AS avg_slope

        FROM road_segments r
        LEFT JOIN administrative_zones z ON r.zone_id = z.zone_id
        WHERE r.geom IS NOT NULL
        ORDER BY r.segment_id
        {limit_clause}
    """
    logger.info("Loading road segments...")
    df = pd.read_sql_query(query, conn)
    if df.empty:
        logger.warning("No road segments with geometry were found.")
    logger.info(f"Loaded {len(df)} road segments.")
    return df


def load_weather_observations(conn, segment_ids, synthetic_dir=None) -> pd.DataFrame:
    """Load and aggregate time-series rainfall for segments."""
    if synthetic_dir:
        logger.info("Loading SYNTHETIC weather observations...")
        return pd.read_csv(os.path.join(synthetic_dir, 'synthetic_weather_aggregated.csv'))

    if not segment_ids:
        return pd.DataFrame()

    query = """
        WITH target_segments AS (
            SELECT r.segment_id, r.geom, COALESCE(z.name, 'Assam') AS state
            FROM road_segments r
            LEFT JOIN administrative_zones z ON r.zone_id = z.zone_id
            WHERE r.geom IS NOT NULL
              AND r.segment_id = ANY(%(sids)s::bigint[])
        ),
        distinct_stations AS (
            SELECT DISTINCT ON (station_or_grid_id) station_or_grid_id, geom
            FROM weather_observations
            WHERE geom IS NOT NULL
        ),
        segment_station_map AS (
            SELECT ts.segment_id, ts.state, nearest.station_or_grid_id
            FROM target_segments ts
            CROSS JOIN LATERAL (
                SELECT ds.station_or_grid_id
                FROM distinct_stations ds
                ORDER BY ds.geom <-> ST_LineInterpolatePoint(ts.geom, 0.5)
                LIMIT 1
            ) nearest
        )
        SELECT 
            m.segment_id, 
            m.state, 
            w.ts, 
            w.rain_mm, 
            w.temp_c, 
            w.source, 
            w.is_forecast, 
            w.valid_at
        FROM segment_station_map m
        JOIN weather_observations w ON w.station_or_grid_id = m.station_or_grid_id
        WHERE (w.ts >= NOW() - INTERVAL '3 years' OR w.valid_at >= NOW())
        ORDER BY m.segment_id, w.ts, w.valid_at
    """

    logger.info(f"Loading weather observations for {len(segment_ids)} segments...")
    sids_list = [int(sid) for sid in segment_ids]
    CHUNK_SIZE = 1000

    total_chunks = math.ceil(len(sids_list) / CHUNK_SIZE)
    dfs = []

    for i in range(total_chunks):
        chunk_sids = sids_list[i * CHUNK_SIZE : (i + 1) * CHUNK_SIZE]
        if total_chunks > 1:
            logger.info(f"  Querying weather chunk {i + 1}/{total_chunks} ({len(chunk_sids)} segments)...")
        chunk_df = pd.read_sql_query(query, conn, params={"sids": chunk_sids})
        dfs.append(chunk_df)

    df = pd.concat(dfs, ignore_index=True) if dfs else pd.DataFrame()
    if df.empty:
        logger.warning("No recent weather observations found in database.")

    return df




def load_historical_flood_labels(conn, synthetic_dir=None) -> pd.DataFrame:
    """Load historical flood occurrences from DB or synthetic CSV."""
    if synthetic_dir:
        logger.info("Loading SYNTHETIC historical flood labels...")
        return pd.read_csv(os.path.join(synthetic_dir, 'synthetic_flood_labels.csv'))
        
    query = """
        SELECT d.disruption_id, d.type, d.affected_segment_ids, d.started_at,
               d.resolved_at, d.confidence,
               EXISTS (
                   SELECT 1 FROM disruption_evidence e
                   WHERE e.disruption_id = d.disruption_id
                     AND e.supports = TRUE
                     AND e.source_type <> 'ml_prediction'
               ) AS has_verified_evidence
        FROM disruptions d
        WHERE d.type IN ('flood', 'landslide', 'road_damage', 'bridge_damage', 'congestion')
    """
    logger.info("Loading historical flood labels...")
    df = pd.read_sql_query(query, conn)
    
    if df.empty:
        logger.error("BLOCKER: No historical flood events found in 'disruptions' table.")
        logger.error("Cannot train model without real historical flood labels.")
        return pd.DataFrame()
        
    records = []
    for _, row in df.iterrows():
        affected_ids = row['affected_segment_ids']
        if isinstance(affected_ids, str):
            try:
                affected_ids = json.loads(affected_ids)
            except json.JSONDecodeError:
                affected_ids = []
        if affected_ids and row['started_at'] is not None and row['has_verified_evidence']:
            for sid in affected_ids:
                records.append({
                    'segment_id': sid,
                    'event_time': _utc_timestamp(row['started_at']),
                    'event_type': row['type'],
                    'flooded': 1
                })
    
    labels_df = pd.DataFrame(records)
    if labels_df.empty:
        logger.error("BLOCKER: Historical flood events exist, but no road segments were spatially mapped.")
        return labels_df
        
    logger.info(f"Loaded {len(labels_df)} real historical flood labels.")
    return labels_df


def _utc_timestamp(value):
    timestamp = pd.Timestamp(value)
    return timestamp.tz_localize('UTC') if timestamp.tzinfo is None else timestamp.tz_convert('UTC')


def build_temporal_feature_rows(segments_df, weather_df, latest_only: bool = False) -> pd.DataFrame:
    """Build leakage-safe segment/time features from spatially matched DB weather."""
    if weather_df.empty:
        return pd.DataFrame()
    weather = weather_df.copy()
    weather['timestamp'] = pd.to_datetime(weather['ts'], utc=True, errors='coerce')
    weather['issued_at'] = weather['timestamp']
    weather['valid_at'] = pd.to_datetime(weather['valid_at'], utc=True, errors='coerce')
    weather['rain_mm'] = pd.to_numeric(weather['rain_mm'], errors='coerce').fillna(0.0)
    weather = weather.dropna(subset=['segment_id', 'timestamp'])
    rows = []
    for segment_id, observations in weather.groupby('segment_id'):
        observations = observations.sort_values('timestamp')
        observed = observations[observations['is_forecast'].fillna(False).astype(bool) == False]
        if observed.empty:
            continue
        pred_times = [observed['timestamp'].max()] if latest_only else observed['timestamp'].drop_duplicates()
        for prediction_time in pred_times:
            if pd.isna(prediction_time):
                continue
            prior = observed[observed['timestamp'] < prediction_time]
            row = {
                'segment_id': segment_id,
                'timestamp': prediction_time,
                'rain_3h': prior[prior['timestamp'] >= prediction_time - pd.Timedelta(hours=3)]['rain_mm'].sum(),
                'rain_6h': prior[prior['timestamp'] >= prediction_time - pd.Timedelta(hours=6)]['rain_mm'].sum(),
                'rain_24h': prior[prior['timestamp'] >= prediction_time - pd.Timedelta(hours=24)]['rain_mm'].sum(),
                'rain_72h': prior[prior['timestamp'] >= prediction_time - pd.Timedelta(hours=72)]['rain_mm'].sum(),
            }

            forecast = observations[
                (observations['is_forecast'].fillna(False).astype(bool))
                & (observations['issued_at'].notna())
                & (observations['issued_at'] <= prediction_time)
                & (observations['valid_at'] > prediction_time)
                & (observations['valid_at'] <= prediction_time + pd.Timedelta(hours=24))
            ]
            row['forecast_rain_24h'] = forecast['rain_mm'].sum()
            rows.append(row)
    features = pd.DataFrame(rows)
    return features.merge(segments_df, on='segment_id', how='inner')


def attach_temporal_labels(
    feature_rows: pd.DataFrame,
    labels_df: pd.DataFrame,
    negative_coverage: Optional[pd.DataFrame] = None,
) -> pd.DataFrame:
    """Attach positives; negatives require an explicit coverage assertion.

    The production caller does not assert negative coverage, so missing events
    remain UNKNOWN rather than being converted into false negatives.
    """
    result = feature_rows.copy()
    result['label_status'] = 'UNKNOWN'
    result['flooded'] = np.nan
    if labels_df.empty:
        return result
    events = labels_df.copy()
    events['event_time'] = pd.to_datetime(events['event_time'], utc=True, errors='coerce')
    for index, row in result.iterrows():
        matching = events[
            (events['segment_id'].astype(str) == str(row['segment_id']))
            & (events['event_time'] > row['timestamp'])
            & (events['event_time'] <= row['timestamp'] + pd.Timedelta(hours=24))
            & (events['event_type'] == 'flood')
        ]
        if not matching.empty:
            result.at[index, 'flooded'] = 1
            result.at[index, 'label_status'] = 'POSITIVE'
    if negative_coverage is not None and not negative_coverage.empty:
        coverage = negative_coverage.copy()
        coverage['timestamp'] = pd.to_datetime(coverage['timestamp'], utc=True, errors='coerce')
        covered = coverage[coverage['covered'] == True]
        for index, row in result[result['label_status'] == 'UNKNOWN'].iterrows():
            matching = covered[
                (covered['segment_id'].astype(str) == str(row['segment_id']))
                & (covered['timestamp'] == row['timestamp'])
            ]
            if not matching.empty:
                result.at[index, 'flooded'] = 0
                result.at[index, 'label_status'] = 'NEGATIVE'
    return result


def ingest_imd(conn):
    """Optionally ingest documented IMD AWS observations into the existing table."""
    try:
        observations = fetch_normalized_observations()
        stats = insert_observations(conn, observations)
    except RuntimeError as error:
        logger.error("IMD ingestion failed: %s", error)
        return {"fetched": 0, "inserted": 0, "duplicates": 0, "failed": True}
    print(
        "IMD: API reachable = YES "
        f"observations fetched = {stats['fetched']} "
        f"observations inserted = {stats['inserted']} "
        f"duplicates skipped = {stats['duplicates']}"
    )
    return stats


def chronological_splits(dataset: pd.DataFrame):
    """Return chronological train/validation/test partitions."""
    ordered = dataset.sort_values('timestamp').reset_index(drop=True)
    if len(ordered) < 3:
        raise ValueError("At least three time-indexed labeled rows are required for chronological splits.")
    train_end = max(1, int(len(ordered) * 0.60))
    validation_end = max(train_end + 1, int(len(ordered) * 0.80))
    validation_end = min(validation_end, len(ordered) - 1)
    return ordered.iloc[:train_end], ordered.iloc[train_end:validation_end], ordered.iloc[validation_end:]


def train_real_model(dataset: pd.DataFrame, model_path=REAL_MODEL_PATH):
    """Train only on explicit positive/negative real labels."""
    labeled = dataset[dataset['label_status'].isin(('POSITIVE', 'NEGATIVE'))].copy()
    if labeled.empty or labeled['flooded'].nunique() < 2:
        raise RuntimeError(
            "REAL TRAINING HALTED: explicit positive and negative observed labels are required; "
            "UNKNOWN rows are excluded."
        )
    train, validation, test = chronological_splits(labeled)
    if train['flooded'].nunique() < 2:
        raise RuntimeError("REAL TRAINING HALTED: chronological training partition lacks both classes.")
    positives = int(train['flooded'].sum())
    negatives = len(train) - positives
    model = xgb.XGBClassifier(
        n_estimators=100, max_depth=6, learning_rate=0.1,
        scale_pos_weight=negatives / positives if positives else 1.0,
        eval_metric='logloss', use_label_encoder=False, n_jobs=-1,
    )
    model.fit(train[MODEL_FEATURES], train['flooded'].astype(int))
    metrics = {}
    for name, partition in (('validation', validation), ('test', test)):
        if partition.empty:
            continue
        probabilities = model.predict_proba(partition[MODEL_FEATURES])[:, 1]
        predictions = (probabilities >= 0.5).astype(int)
        metrics[name] = {
            'precision': precision_score(partition['flooded'], predictions, zero_division=0),
            'recall': recall_score(partition['flooded'], predictions, zero_division=0),
            'f1': f1_score(partition['flooded'], predictions, zero_division=0),
            'roc_auc': roc_auc_score(partition['flooded'], probabilities)
            if partition['flooded'].nunique() > 1 else None,
        }
    os.makedirs(os.path.dirname(model_path), exist_ok=True)
    model.save_model(model_path)
    print("REAL MODEL METRICS")
    print(json.dumps(metrics, indent=2, default=str))
    return model, metrics


def audit_database(conn):
    """Read-only audit of the production tables used by the real-data path."""
    queries = {
        'road_segments_by_state': """
            SELECT z.name AS state, COUNT(*) AS segments
            FROM road_segments r JOIN administrative_zones z ON z.zone_id = r.zone_id
            WHERE z.name IN (
                'Assam', 'Arunachal Pradesh', 'Meghalaya', 'Manipur',
                'Mizoram', 'Nagaland', 'Tripura', 'Sikkim'
            )
            GROUP BY z.name ORDER BY z.name
        """,
        'weather': """
            SELECT COUNT(*) AS records, MIN(ts) AS first_ts, MAX(ts) AS last_ts,
                   COUNT(*) FILTER (WHERE is_forecast) AS forecast_records,
                   COUNT(*) FILTER (WHERE source = 'imd') AS imd_records,
                   COUNT(*) FILTER (WHERE source = 'open_meteo') AS open_meteo_records
            FROM weather_observations
        """,
        'disruptions_by_type': """
            SELECT type, COUNT(*) AS records, MIN(started_at) AS first_started,
                   MAX(started_at) AS last_started
            FROM disruptions GROUP BY type ORDER BY type
        """,
        'evidence': """
            SELECT COUNT(*) AS evidence_records,
                   COUNT(*) FILTER (WHERE supports) AS supporting_records,
                   COUNT(DISTINCT source_type) AS source_types
            FROM disruption_evidence
        """,
        'segment_state': "SELECT COUNT(*) AS records FROM segment_state",
        'risk_scores': "SELECT COUNT(*) AS records FROM risk_scores",
    }
    print("DATABASE AUDIT (READ ONLY)")
    report = {}
    for name, query in queries.items():
        report[name] = pd.read_sql_query(query, conn)
        print(f"\n{name}:")
        print(report[name].to_string(index=False))
    return report

def engineer_features(segments_df, weather_df) -> pd.DataFrame:
    """Build feature matrix."""
    logger.info("Engineering features...")
    segment_columns = {'length_m', 'highway', 'surface', 'gsi_susceptibility', 'avg_slope'}
    if segment_columns.issubset(weather_df.columns):
        df = weather_df.copy()
    else:
        df = pd.merge(segments_df, weather_df, on='segment_id', how='left')
    
    # Fill NAs
    df['gsi_susceptibility'] = df['gsi_susceptibility'].astype(float).fillna(0.0)
    df['avg_slope'] = df['avg_slope'].astype(float).fillna(0.0)
    df['length_m'] = df['length_m'].astype(float).fillna(0.0)
    
    df['rain_3h'] = df['rain_3h'].fillna(0.0)
    df['rain_6h'] = df['rain_6h'].fillna(0.0)
    df['rain_24h'] = df['rain_24h'].fillna(0.0)
    df['rain_72h'] = df['rain_72h'].fillna(0.0)
    df['forecast_rain_24h'] = df['forecast_rain_24h'].fillna(0.0)
    
    # Categorical encoding
    df['highway_encoded'] = df['highway'].astype('category').cat.codes
    df['surface_encoded'] = df['surface'].astype('category').cat.codes
    
    timestamp_values = df['timestamp'] if 'timestamp' in df.columns else pd.Series(pd.NaT, index=df.index)
    timestamps = pd.to_datetime(timestamp_values, utc=True, errors='coerce')
    if timestamps.isna().all():
        timestamps = pd.Series(pd.Timestamp.now(tz='UTC'), index=df.index)
    df['month'] = timestamps.dt.month
    df['day_of_year'] = timestamps.dt.dayofyear
    df['is_monsoon'] = timestamps.dt.month.between(6, 9).astype(int)
    
    return df

def build_training_dataset(features_df, labels_df) -> Tuple[pd.DataFrame, pd.Series]:
    """Combine explicitly labeled positive rows with non-disrupted segment negatives."""
    if labels_df.empty or features_df.empty:
        return pd.DataFrame(), pd.Series(dtype=int)

    pos_sids = set(labels_df['segment_id'].tolist())
    train_df = features_df.copy()
    train_df['flooded'] = train_df['segment_id'].apply(lambda sid: 1 if sid in pos_sids else 0)

    X = train_df[MODEL_FEATURES]
    y = train_df['flooded']
    logger.info(f"Built training dataset: {len(X)} rows ({int(y.sum())} positive, {len(y) - int(y.sum())} negative)")
    return X, y


def train_model(X, y):
    """Train XGBoost binary classifier."""
    logger.info("Training XGBoost model...")
    pos_count = y.sum()
    neg_count = len(y) - pos_count
    scale_pos_weight = neg_count / pos_count if pos_count > 0 else 1.0
    
    model = xgb.XGBClassifier(
        n_estimators=100,
        max_depth=6,
        learning_rate=0.1,
        scale_pos_weight=scale_pos_weight,
        eval_metric='logloss',
        use_label_encoder=False,
        n_jobs=-1
    )
    
    X_train, X_val, y_train, y_val = train_test_split(X, y, test_size=0.2, shuffle=False)
    
    model.fit(X_train, y_train)
    return model, X_val, y_val

def validate_model(model, X_val, y_val):
    """Validate and report metrics."""
    logger.info("Validating model...")
    y_pred = model.predict(X_val)
    y_prob = model.predict_proba(X_val)[:, 1]
    
    precision = precision_score(y_val, y_pred, zero_division=0)
    recall = recall_score(y_val, y_pred, zero_division=0)
    f1 = f1_score(y_val, y_pred, zero_division=0)
    
    try:
        roc_auc = roc_auc_score(y_val, y_prob)
    except ValueError:
        roc_auc = 0.0 
        
    logger.info(f"Validation Metrics: Precision={precision:.3f}, Recall={recall:.3f}, F1={f1:.3f}, ROC-AUC={roc_auc:.3f}")

def predict_current_risk(model, features_df) -> pd.Series:
    """Predict risk for all segments."""
    X = features_df[MODEL_FEATURES]
    logger.info("Generating predictions...")
    probs = model.predict_proba(X)[:, 1]
    return probs


def load_active_disruption_adjustments(conn, segment_ids) -> pd.DataFrame:
    """Read only current, spatially mapped disruptions from the common table.

    This is deliberately post-model fusion: the trained XGBoost feature list
    remains unchanged, so the saved model is never given incompatible inputs.
    """
    if not segment_ids:
        return pd.DataFrame(columns=['segment_id', 'type', 'severity', 'confidence'])
    query = """
        SELECT DISTINCT ON (segment_id)
               segment_id, type, severity, confidence
          FROM (
            SELECT unnest(affected_segment_ids)::bigint AS segment_id,
                   type::text, severity::text, COALESCE(confidence, 0)::float AS confidence,
                   started_at
              FROM disruptions
             WHERE status IN ('active', 'monitoring')
               AND (expected_clear_at IS NULL OR expected_clear_at > NOW())
               AND resolved_at IS NULL
               AND affected_segment_ids && %s::bigint[]
          ) active
         ORDER BY segment_id, started_at DESC
    """
    return pd.read_sql_query(query, conn, params=[list(map(int, segment_ids))])


def apply_disruption_aware_adjustment(segment_ids, probabilities, disruptions: pd.DataFrame) -> pd.Series:
    """Raise (never lower) flood-risk output when current evidence affects a segment."""
    result = pd.Series(probabilities, dtype=float).clip(0.0, 1.0).reset_index(drop=True)
    if disruptions.empty:
        return result
    severity_weight = {'unknown': .20, 'low': .35, 'medium': .55, 'high': .75, 'critical': 1.0}
    by_segment = {
        str(row.segment_id): min(1.0, float(row.confidence) * severity_weight.get(str(row.severity), .35))
        for row in disruptions.itertuples(index=False)
    }
    for index, segment_id in enumerate(segment_ids):
        evidence_risk = by_segment.get(str(segment_id))
        if evidence_risk is not None:
            result.iloc[index] = max(result.iloc[index], evidence_risk)
    return result

def write_risk_scores(conn, segment_ids, probabilities, dry_run=False):
    """Write predictions to DB."""
    if conn is None:
        logger.info("[SYNTHETIC MODE] Skipping DB INSERT to risk_scores.")
        return
        
    logger.info(f"Writing {len(segment_ids)} predictions to risk_scores...")
    if dry_run:
        logger.info("[DRY-RUN] Skipping DB INSERT to risk_scores.")
        return

    now = datetime.now(timezone.utc)
    records = [(int(sid), now, '24h', 'flood', float(prob)) for sid, prob in zip(segment_ids, probabilities)]
    # A repeated refresh against unchanged data should not grow risk_scores.
    # There is no model-input hash column in the existing schema, so use the
    # latest value for the same segment/horizon/type inside the refresh window.
    with conn.cursor() as cur:
        cur.execute("""
            SELECT DISTINCT ON (segment_id) segment_id, probability::float
              FROM risk_scores
             WHERE segment_id = ANY(%s::bigint[])
               AND horizon_h = '24h'::"RiskHorizon"
               AND risk_type = 'flood'::"RiskType"
               AND ts > NOW() - INTERVAL '10 minutes'
             ORDER BY segment_id, ts DESC
        """, ([record[0] for record in records],))
        recent = {int(segment_id): float(probability) for segment_id, probability in cur.fetchall()}
    records = [record for record in records if abs(recent.get(record[0], -1) - record[4]) > 0.000001]
    if not records:
        logger.info("Risk scores unchanged in the current refresh window.")
        return
    
    query = """
        INSERT INTO risk_scores (segment_id, ts, horizon_h, risk_type, probability)
        VALUES %s
    """
    with conn.cursor() as cur:
        psycopg2.extras.execute_values(cur, query, records, template="(%s, %s, %s, %s, %s)")
    conn.commit()
    logger.info("Inserted risk scores.")

def update_segment_state(conn, segment_ids, probabilities, dry_run=False):
    """Update DB segment_state."""
    if conn is None:
        logger.info("[SYNTHETIC MODE] Skipping DB UPDATE to segment_state.")
        return
        
    logger.info(f"Updating segment_state for {len(segment_ids)} segments...")
    if dry_run:
        logger.info("[DRY-RUN] Skipping DB UPDATE to segment_state.")
        return

    records = [(float(prob), datetime.now(timezone.utc), int(sid)) for sid, prob in zip(segment_ids, probabilities)]
    
    query = """
        UPDATE segment_state 
        SET predicted_risk_24h = data.prob, updated_at = data.updated
        FROM (VALUES %s) AS data(prob, updated, sid)
        WHERE segment_state.segment_id = data.sid
    """
    with conn.cursor() as cur:
        psycopg2.extras.execute_values(cur, query, records, template="(%s, %s, %s)")
    conn.commit()
    logger.info("Updated segment_state.")

def write_disruption_predictions(conn, route_predictions, dry_run=False):
    """Write route disruption output to segment_disruption_predictions table."""
    if conn is None:
        logger.info("[SYNTHETIC MODE] Skipping DB INSERT to segment_disruption_predictions.")
        return
    if dry_run:
        logger.info("[DRY-RUN] Skipping DB INSERT to segment_disruption_predictions.")
        return
    if route_predictions is None or route_predictions.empty:
        return

    logger.info(f"Writing {len(route_predictions)} predictions to segment_disruption_predictions table...")
    now = datetime.now(timezone.utc)
    valid_until = now + timedelta(hours=24)
    records = []
    for _, row in route_predictions.iterrows():
        records.append((
            int(row['segment_id']),
            str(row.get('route', '')),
            now,
            valid_until,
            '24h',
            float(row.get('flood', 0.0)),
            float(row.get('landslide', 0.0)),
            float(row.get('heavy_rain', 0.0)),
            float(row.get('overall_disruption_probability', 0.0)),
            str(row.get('risk', 'LOW')),
            str(row.get('expected_impact', 'LOW')),
            str(row.get('recommendation', 'PROCEED')),
            json.dumps(row.get('reason', [])),
            'v1-xgboost-prod',
            now,
        ))
    query = """
        INSERT INTO segment_disruption_predictions (
            segment_id, route_name, ts, valid_until, horizon_h,
            flood_probability, landslide_probability, heavy_rain_probability,
            overall_disruption_probability, risk_level, expected_impact,
            recommendation, reasons, model_version, created_at
        ) VALUES %s
    """
    try:
        with conn.cursor() as cur:
            psycopg2.extras.execute_values(
                cur, query, records,
                template="(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s)",
                page_size=1000,
            )
        conn.commit()
        logger.info("Inserted %d records into segment_disruption_predictions table (road_segments unchanged).", len(records))
    except Exception as exc:
        conn.rollback()
        logger.error("Write to segment_disruption_predictions failed: %s", exc)
        raise



def risk_level_from_probability(probability):
    """Map a predicted probability to an MVP presentation category."""
    if probability < 0.25:
        return 'LOW'
    if probability < 0.50:
        return 'INTERMEDIATE'
    if probability < 0.75:
        return 'HIGH'
    return 'SEVERE'


def build_segment_risk_output(features_df, probabilities):
    """Build sorted segment-level risk output without changing prediction values."""
    result = features_df[['segment_id', 'length_m']].copy()
    result['probability'] = pd.Series(probabilities, index=result.index, dtype=float)
    result['risk_level'] = result['probability'].map(risk_level_from_probability)
    result['length_km'] = result['length_m'] / 1000.0
    return result[['segment_id', 'probability', 'risk_level', 'length_m', 'length_km']].sort_values(
        'probability', ascending=False
    ).reset_index(drop=True)


def calculate_impact(features_df, probabilities):
    """Print and return segment-level and category risk summaries."""
    segment_results = build_segment_risk_output(features_df, probabilities)
    summary = {}
    for level in RISK_LEVELS:
        category = segment_results[segment_results['risk_level'] == level]
        summary[level] = {
            'segments': len(category),
            'road_km': category['length_m'].sum() / 1000.0,
        }

    print("\n========================================")
    print("FLOOD RISK SUMMARY - NEXT 24 HOURS")
    print("========================================\n")
    print(f"Total segments scored: {len(segment_results)}\n")
    for level in RISK_LEVELS:
        print(f"{level:<14}: {summary[level]['segments']} segments | "
              f"{summary[level]['road_km']:.2f} km")

    print("\n========================================")
    print("TOP HIGH-RISK SEGMENTS")
    print("========================================\n")
    print("Segment ID    Probability    Risk Level    Road km")
    print("---------------------------------------------------")
    for _, row in segment_results.head(20).iterrows():
        print(f"{row['segment_id']:<13} {row['probability']:<13.3f} "
              f"{row['risk_level']:<13} {row['length_km']:.2f}")

    return segment_results, summary


def _rainfall_hazard_score(rain_24h, rain_72h, forecast_rain_24h):
    """Deterministic MVP score; not a calibrated probability."""
    score = (
        pd.to_numeric(rain_24h, errors='coerce').fillna(0.0) / 100.0
        + pd.to_numeric(rain_72h, errors='coerce').fillna(0.0) / 250.0
        + pd.to_numeric(forecast_rain_24h, errors='coerce').fillna(0.0) / 100.0
    ) / 3.0
    return score.clip(0.0, 1.0)


def disruption_risk_level(probability):
    """Map route disruption probability to the requested four levels."""
    if probability < 0.25:
        return 'LOW'
    if probability < 0.50:
        return 'MEDIUM'
    if probability < 0.75:
        return 'HIGH'
    return 'CRITICAL'


def _feature_reason(row, medians):
    reasons = []
    if row['heavy_rain'] > 0 and row['heavy_rain'] >= medians['heavy_rain']:
        if row.get('forecast_rain_24h', 0) > 0:
            reasons.append('Heavy rainfall forecast')
        if row.get('rain_24h', 0) > 0:
            reasons.append('High cumulative rainfall')
    if row['landslide'] > 0 and row['landslide'] >= medians['landslide']:
        if row.get('avg_slope', 0) > 0:
            reasons.append('Steep terrain')
        if row.get('gsi_susceptibility', 0) > 0:
            reasons.append('Landslide-prone road segment')
    if row['flood'] > 0 and row['flood'] >= medians['flood']:
        reasons.append('Elevated flood disruption probability')
    return reasons or ['No elevated available hazard feature']


def build_route_disruption_output(features_df, flood_probabilities, route=None):
    """Build route-disruption records from the existing model/features."""
    output = features_df.copy()
    output['flood'] = pd.Series(flood_probabilities, index=output.index).clip(0.0, 1.0)
    output['landslide'] = (
        pd.to_numeric(output['avg_slope'], errors='coerce').fillna(0.0).clip(0, 45) / 45.0
        * pd.to_numeric(output['gsi_susceptibility'], errors='coerce').fillna(0.0).clip(0, 1)
    ).clip(0.0, 1.0)
    rain_24h = pd.to_numeric(
        output['rain_24h'] if 'rain_24h' in output else pd.Series(0.0, index=output.index),
        errors='coerce',
    ).fillna(0.0)
    forecast_rain = pd.to_numeric(
        output['forecast_rain_24h']
        if 'forecast_rain_24h' in output else pd.Series(0.0, index=output.index),
        errors='coerce',
    ).fillna(0.0)
    rain_72h = pd.to_numeric(
        output['rain_72h'] if 'rain_72h' in output else pd.Series(0.0, index=output.index),
        errors='coerce',
    ).fillna(0.0)
    output['heavy_rain'] = _rainfall_hazard_score(rain_24h, rain_72h, forecast_rain)
    output['overall_disruption_probability'] = output[
        ['flood', 'landslide', 'heavy_rain']
    ].max(axis=1).clip(0.0, 1.0)
    output['risk'] = output['overall_disruption_probability'].map(disruption_risk_level)
    output['expected_impact'] = output['risk']
    medians = output[['flood', 'landslide', 'heavy_rain']].median().to_dict()
    output['reason'] = output.apply(lambda row: _feature_reason(row, medians), axis=1)
    output['recommendation'] = output['risk'].map({
        'LOW': 'PROCEED',
        'MEDIUM': 'PROCEED WITH CAUTION',
        'HIGH': 'MONITOR CONDITIONS',
        'CRITICAL': 'AVOID / USE ALTERNATIVE ROUTE',
    })
    if route:
        output['route'] = route
    else:
        output['route'] = output['segment_id'].map(lambda sid: f"Segment {sid}")
    columns = [
        'route', 'segment_id', 'overall_disruption_probability', 'risk',
        'flood', 'landslide', 'heavy_rain', 'expected_impact', 'reason',
        'recommendation',
    ]
    return output[columns]


def save_route_predictions(route_predictions, output_dir):
    """Persist actual pipeline output as CSV and print one valid JSON summary."""
    output_path = os.path.join(output_dir, 'prediction.csv')
    csv_output = route_predictions.copy()
    csv_output['reason'] = csv_output['reason'].map(json.dumps)
    csv_output.to_csv(output_path, index=False)
    hazards = {
        hazard: float(route_predictions[hazard].max())
        for hazard in ('flood', 'landslide', 'heavy_rain')
    }
    overall = float(route_predictions['overall_disruption_probability'].max())
    reasons = []
    for values in route_predictions['reason']:
        for reason in values:
            if reason not in reasons and reason != 'No elevated available hazard feature':
                reasons.append(reason)
    if not reasons:
        reasons = ['No elevated available hazard feature']
    summary = {
        'route': route_predictions['route'].iloc[0],
        'overall_disruption_probability': overall,
        'risk': disruption_risk_level(overall),
        'hazards': hazards,
        'expected_impact': disruption_risk_level(overall),
        'reason': reasons,
        'recommendation': {
            'LOW': 'PROCEED',
            'MEDIUM': 'PROCEED WITH CAUTION',
            'HIGH': 'MONITOR CONDITIONS',
            'CRITICAL': 'AVOID / USE ALTERNATIVE ROUTE',
        }[disruption_risk_level(overall)],
    }
    print(json.dumps(summary, indent=2))
    logger.info("Saved route disruption predictions to %s", output_path)
    return output_path


def save_synthetic_risk_predictions(segment_results, synthetic_dir):
    """Save synthetic presentation output only; never write it to PostgreSQL."""
    output_path = os.path.join(synthetic_dir, 'synthetic_risk_predictions.csv')
    segment_results.to_csv(output_path, index=False)
    logger.info("Saved synthetic risk predictions to %s", output_path)
    return output_path

def run_synthetic(args):
    segments_df = load_road_segments(None, args.synthetic_data_dir)
    weather_df = load_weather_observations(
        None, segments_df['segment_id'].tolist(), args.synthetic_data_dir
    )
    labels_df = load_historical_flood_labels(None, args.synthetic_data_dir)
    if labels_df.empty:
        logger.error("Pipeline HALTED: Missing synthetic labels.")
        return
    features_df = engineer_features(segments_df, weather_df)
    X, y = build_training_dataset(features_df, labels_df)
    if len(y) < 10 or y.sum() == 0 or y.sum() == len(y):
        logger.error("Pipeline HALTED: Insufficient synthetic class distribution.")
        return
    model, X_val, y_val = train_model(X, y)
    validate_model(model, X_val, y_val)
    probabilities = predict_current_risk(model, features_df)
    segment_results, _ = calculate_impact(features_df, probabilities)
    save_synthetic_risk_predictions(segment_results, args.synthetic_data_dir)
    route_predictions = build_route_disruption_output(
        features_df, probabilities, route=args.route
    )
    save_route_predictions(route_predictions, os.path.dirname(__file__))
    return {
        "status": "success",
        "mode": "synthetic",
        "segments_scored": len(segment_results),
        "summary": summary,
        "top_segments": segment_results.head(20).to_dict(orient="records"),
        "route_disruptions": route_predictions.head(20).to_dict(orient="records") if not route_predictions.empty else [],
    }


def run_real(args):
    conn = get_db_connection()
    try:
        if args.ingest_imd:
            ingest_imd(conn)
            return {"status": "success", "action": "ingest_imd"}
        if args.audit:
            audit_database(conn)
            return {"status": "success", "action": "audit"}
        segments_df = load_road_segments(conn, limit=getattr(args, 'limit', None))
        if segments_df.empty:
            raise RuntimeError("No North-East India road segments are available.")
        weather_df = load_weather_observations(conn, segments_df['segment_id'].tolist())
        if weather_df.empty:
            raise RuntimeError("No spatially matchable production weather observations are available.")
        temporal_features = build_temporal_feature_rows(segments_df, weather_df, latest_only=(not args.train))
        if temporal_features.empty:
            raise RuntimeError("No leakage-safe temporal weather features could be built.")

        if args.train:
            audit_database(conn)
            labels_df = load_historical_flood_labels(conn)
            dataset = attach_temporal_labels(temporal_features, labels_df)
            dataset = engineer_features(segments_df, dataset)
            positive = int((dataset['label_status'] == 'POSITIVE').sum())
            unknown = int((dataset['label_status'] == 'UNKNOWN').sum())
            print(f"REAL LABEL STATUS: {positive} POSITIVE, 0 NEGATIVE, {unknown} UNKNOWN")
            train_real_model(dataset)
            return {"status": "success", "action": "train", "positive_labels": positive, "unknown_labels": unknown}

        model = xgb.XGBClassifier()
        if os.path.exists(args.model_path):
            model.load_model(args.model_path)
            logger.info("Loaded trained model from %s", args.model_path)
        else:
            logger.info("Trained model not found at %s. Training baseline model from real historical data...", args.model_path)
            labels_df = load_historical_flood_labels(conn)
            features_for_train = engineer_features(segments_df, temporal_features)
            X, y = build_training_dataset(features_for_train, labels_df)
            if not X.empty and y.nunique() >= 2:
                model, X_val, y_val = train_model(X, y)
                validate_model(model, X_val, y_val)
                os.makedirs(os.path.dirname(args.model_path), exist_ok=True)
                model.save_model(args.model_path)
                logger.info("Saved trained model to %s", args.model_path)
            else:
                raise RuntimeError("Insufficient class distribution to train flood model.")

        latest = temporal_features.sort_values('timestamp').groupby('segment_id').tail(1)
        latest = engineer_features(segments_df, latest)
        probabilities = predict_current_risk(model, latest)
        active_disruptions = load_active_disruption_adjustments(conn, latest['segment_id'].tolist())
        probabilities = apply_disruption_aware_adjustment(latest['segment_id'].tolist(), probabilities, active_disruptions)
        segment_results, summary = calculate_impact(latest, probabilities)
        route_predictions = build_route_disruption_output(
            latest, probabilities, route=args.route
        )
        save_route_predictions(route_predictions, os.path.dirname(__file__))
        # Write exclusively to segment_disruption_predictions table (road_segments remains untouched)
        write_disruption_predictions(conn, route_predictions, args.dry_run)
        print(f"Production predictions written for {len(segment_results)} segments into segment_disruption_predictions table (road_segments unchanged).")

        return {
            "status": "success",
            "mode": "real",
            "segments_scored": len(segment_results),
            "summary": summary,
            "top_segments": segment_results.head(20).to_dict(orient="records"),
            "route_disruptions": route_predictions.head(20).to_dict(orient="records") if not route_predictions.empty else [],
        }
    finally:
        conn.close()
        logger.info("Database connection closed.")


def main(
    args: Optional[argparse.Namespace] = None,
    dry_run: bool = False,
    synthetic_data_dir: Optional[str] = None,
    predict_live: bool = False,
    audit: bool = False,
    train: bool = False,
    ingest_imd: bool = False,
    model_path: str = REAL_MODEL_PATH,
    route: Optional[str] = None,
    limit: Optional[int] = None,
) -> dict:
    if args is None:
        args = argparse.Namespace(
            dry_run=dry_run,
            synthetic_data_dir=synthetic_data_dir,
            predict_live=predict_live,
            audit=audit,
            train=train,
            ingest_imd=ingest_imd,
            model_path=model_path,
            route=route,
            limit=limit,
        )
    if args.synthetic_data_dir:
        return run_synthetic(args) or {"status": "synthetic_halted"}
    if not (args.audit or args.ingest_imd or args.train or args.predict_live):
        args.predict_live = True
    try:
        res = run_real(args)
        return res or {"status": "success"}
    except RuntimeError as error:
        logger.error(str(error))
        return {"status": "error", "message": str(error)}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description="Flood Risk Prediction Pipeline")
    parser.add_argument('--dry-run', action='store_true', help="Execute without writing to DB")
    parser.add_argument('--synthetic-data-dir', type=str, help="Run isolated synthetic mode")
    modes = parser.add_mutually_exclusive_group()
    modes.add_argument('--audit', action='store_true', help="Run read-only production audit")
    modes.add_argument('--ingest-imd', action='store_true', help="Fetch documented IMD AWS observations")
    modes.add_argument('--train', action='store_true', help="Train from real temporal labels")
    modes.add_argument('--predict-live', action='store_true', help="Predict and write production risk")
    parser.add_argument('--model-path', default=REAL_MODEL_PATH)
    parser.add_argument('--route', help="Actual route label for generated disruption output")
    parser.add_argument('--limit', type=int, default=None, help="Limit number of road segments to score")
    cli_args = parser.parse_args()
    if not (cli_args.audit or cli_args.ingest_imd or cli_args.train or cli_args.predict_live or cli_args.synthetic_data_dir):
        cli_args.audit = True
    main(args=cli_args)

