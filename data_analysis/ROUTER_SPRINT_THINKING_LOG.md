# Router Sprint — Thinking Log & Back-and-Forth Notes

*(Written in my own voice, keeping the exact train of thought, what triggered each realization, my exact words, and inline clarifications where needed so we don't lose why we decided what we decided.)*

---

## 1. How It Started: The Dishonest ETA Bug

**What I noticed:**
I found a bug where the ETA calculations in our router were completely dishonest (e.g., Guwahati to Jorhat showing `13 hr 45 min` for 308 km, or Silchar to Jorhat showing `39 hr 27 min` for 405 km, when public OSRM showed ~5–6 hours).

**What I asked:**
> "this is the bug i found and i realised that ETA calculation in our router r not honest . explain how ETA is calculated in our router"

**What we found out under the hood:**
1. In OSRM, every road edge has two separate numbers:
   - `duration` (seconds) = $\frac{\text{distance}}{\text{speed} / 3.6} \rightarrow$ **used ONLY to report the ETA to the user**.
   - `weight` = $\frac{\text{distance}}{\text{rate}} \rightarrow$ **used by Dijkstra / MLD to choose the best path** (our Lua profile sets `weight_name = 'routability'`).
2. **Why our ETA was getting corrupted:**
   When `osrm-customize --segment-speed-file segment_weights.csv` runs, the CSV format is:
   `from_osm_node_id, to_osm_node_id, speed_kmh [, rate]`
   - **Rule in OSRM's C++ code:** If you only pass **3 columns** (`from_node, to_node, speed`) and omit the 4th column (`rate`), OSRM overwrites **BOTH** `duration` AND `weight` using `speed`!
   - Our `webhook.py` was only writing 3 columns (`from_node, to_node, speed`).
   - And when a disruption was logged as `impassable`, we were setting `speed = 1.0 km/h` (instead of `0`, so that if a user dropped a pin inside a disrupted zone, OSRM could still route out of it instead of returning `NoRoute`).
   - Because we used `1.0 km/h` with a 3-column CSV, if a route was forced to cross even 5–8 km of a `1.0 km/h` zone, OSRM added **5 to 8 hours** of fake driving time to the ETA (`duration`)!

---

## 2. First Back-and-Forth: `rate` vs `speed`, Impassable Roads, and Observed vs Predicted Disruptions

**My next thought / question:**
> "rate is how much osrm tries to avoid that path , duration is if tht path is taken then how much ETA increases? so impassable roads should have near 0 speed or near inf rate? and what about observed disruptions vs predicted disruptions"

*(Clarification on `rate` direction in OSRM: In OSRM, $\text{weight} = \frac{\text{length}}{\text{rate}}$, so `rate` is in the **denominator**—higher `rate` means lower weight (preferred), and **near-0 `rate`** means **near-infinite weight** (strongly avoided).)*

**How we clarified this:**
- `rate` controls **how hard OSRM tries to avoid the path** ($\text{weight} = \text{length} / \text{rate}$). To make OSRM avoid a segment at all costs, `rate` should be **near `0`** (e.g. `0.01`), which makes `weight` **near $\infty$**.
- `speed` controls **how much the ETA (`duration`) increases IF the truck is forced to take that path anyway** ($\text{duration} = \text{length} / (\text{speed} / 3.6)$).
- So if we give an impassable/avoided road a **near-0 `rate`** (so OSRM detours up to hundreds of km around it), we **don't** need to set `speed = 1.0 km/h`! We can keep `speed` at a realistic crawl speed (or whatever the physical slowdown actually is) so that if a pin is dropped inside the zone, the 2 km exit doesn't add 2 fake hours to the ETA.

**My follow-up realization:**
> "so static_risk impacts weight , predictions vs observation should impact weight , disruption type should impact speed"
> "we r calling our weight routability and thats it?"

- Yes: `weight_name = 'routability'` in `ner_truck_profile.lua` is just the label OSRM gives to `weight`.
- **What impacts `weight` (via `rate`):** Static risk (which we later refine into `base_rate`) + whether a disruption is predicted vs. observed (how strongly we want OSRM to avoid the road).
- **What impacts `speed` (and therefore `duration` / ETA):** The physical disruption type / slowdown (how fast the truck actually moves if it drives on that segment).

---

## 3. Second Discovery: Why Deleted Disruptions Still Showed Crazy ETAs ("Ghost 1.0 km/h Edges")

**What I noticed next:**
I deleted all disruptions, so the map was completely clear around Guwahati–Jorhat and Silchar–Jorhat, and yet the ETA was *still* 13h 45m and 39h 27m!

> "see now no disruption is around these , still see the ETA diff"
> "i deleted all disruptions , now go clean the db such that all roads have current_speed=base_speed"
> "actually we will handle the rate vs speed logic later rn i just wanted u to fix ghost 1.0 km/h on disruption deletion"

**What we discovered when we cleaned the DB and checked EC2:**
1. Even after deleting all disruptions, `road_segments` in RDS still had `6,625` segments with `current_speed < base_speed` (including `1,636` segments stuck at `1.0 km/h`).
2. Worse: when we deleted all disruptions and sent an empty `segment_weights.csv` to EC2, **OSRM still returned `13h 45m` and `39h 27m`!**
3. Only when we explicitly sent the `67,185` directed node pairs `(from_node, to_node, base_speed)` to `/webhook/segments` on EC2 did the ETAs immediately drop to normal (`4h 33m` and `6h 11m`).

**That led directly to my next 3 questions:**
> "lets learn more abhi ke liye lets work on router:
> 1. figure out what should impact rate and what should impact speed.
> 2. how ETAs stay honest
> 3. when i log a disruption i send all segment and the nodes lying on the segments in speed file (which is the right thing to do) , but do i need to send segments corresponding to all active disruptions(meaning changes to weight of nodes r not permanent i.e after each customisation all nodes which r not in speed file return back to their initial value) or are these changes permanent(meaning when decay happens , removing segments from latest speed file is not the way u do it, but u rather explicitly send a new customisation request to bring back the weight to initial value, meaning weight needs to be stored in db)"

**The Answer to #3 (Crucial OSRM Architecture Fact):**
- **`osrm-customize --segment-speed-file` mutates `ner_tagged.osrm.ebg` and `.enw` IN-PLACE on disk!**
- OSRM does **NOT** keep a copy of the original speeds/rates and does **NOT** reset omitted nodes after each customization.
- Once a segment's `speed` and `rate` are changed in `.ebg`, **they stay at that new value permanently** until a future CSV explicitly includes `(from_node, to_node, new_speed, new_rate)`!
- Simply removing a decayed/deleted disruption's segments from the next CSV does nothing—they stay stuck at their disrupted values forever.

---

## 4. The Big Development Sprint: What Inspired It

> "the long term plan its going to be a big development sprint where we will update the router.
>
> **what inspires it:**
> 1. i found that osrm speed file can have 4 parameters not 3 (till now i had been trying to handle *disruption leading to blocking or slowing roads* solely by using speed of segment . this meant if i wanted to avoid a road because it was raining heavily then i would be trying to 1. reduce speed fairly enough for router to see the path as genuinely bad 2. while also not reducing it much else this would corrupt ETA. Now i learnt that i can handle "router avoiding a segment" using rate and use speed for disruptions that would genuinely slow down the truck) 
> 2. i found OSRM customisation updates the ebg binary in place . so once a disruption led to change in rate and speed of a segment , it stays to the new value permanently until u explicitly change it. [i earlier used to think that osrm keeps track of original values and when u customise it changes rate and speed of only those nodes which were in speed file for THIS customisation , this is what inspired us to send all ACTIVE disruptions every single time a new disruption comes , it also led us to think that if we want osrm to know a disruption ended we need to send a speed csv which has all disrupted nodes except the nodes corresponding to the disruption we wanna decay] [but this is not the case , so we need to 1. track base speed and base rate along with current speed and rate , 2. explicitly send a speed file restoring the rate and speed to base rate and speed when we want a disruption to decay and it also means we need to send only the newly disrupted segments when a disruption occurs not all currently disrupted segments]
> 3. dem features like high slope, high elevation have higher correlation with landslide susceptibility than to flood susceptibility , so a landslide prone segment looks more risky than a flood prone segment. what we would rather do is use dem features and physical info like distance from river to convert area wide flood or land susceptibility to road specific susceptibility ,not directly as a variable for static risk
> 4. i want rate to be a function of `[disaster proneness, ease_of_rerouting, disruption_driven_penalty_score]`. where `disruption_driven_penalty_score` is *how strongly we want osrm to avoid this segment as its either disrupted(observed disruption) or is predicted to be disrupted* (calculation of this will be handled by disruption logger module , osrm would just receive rate parameter directly) and `ease_of_rerouting` is how easy is to switch to a diff path if the need be (so it has number of segments that share a node with this segment , which is number of available ways from this segment and if we have data about UTurns in the road graph then we can also calculate how far is a u turn).
> we are basically deprecating static risk and replacing it with `base_rate`
>
> **where router finishes and disruption logger starts:**
> we would calculate `base_rate` and `base_speed` and store it in db.
> router doesn't need to worry about how `current_speed` and `current_rate` is calculated , the logger does that."

---

## 5. Finding the Rasters & Rethinking What "Susceptibility" vs "Risk" vs "Weather" Really Means

**My constraints on the rasters:**
> "about 2nd i m rn fine (i would inspect more into maths when i find something is not working) , about 1st : firstly note that we dont need 2 rasters with same pixel size or same pixel location(we are calculating flood risk and landslide susceptibilty separately ) and second we would want a raster with smaller pixel size , so check on a publicly available raster that doesnt need me to login through my college email or want my HOD involved(personal email is fine) , find 1 for each"

**What we found (zero login, high resolution):**
1. **Landslide (~100m resolution):**
   - **Indian Landslide Susceptibility Map (ILSM)** by IIT Delhi on Zenodo (`https://zenodo.org/records/10085272`).
   - Has `probability.tif` in `[0.0, 1.0]` at `0.001°` (~100m) resolution across all of India (10× smaller pixels than our old 1km NASA raster, and already on a `[0, 1]` scale so `0` is true zero susceptibility, avoiding the min-max sample normalization trap).
2. **Flood (Two candidate types we looked at):**
   - **2A: JRC Copernicus CEMS-GloFAS v2.1.2 (`90m` resolution, open FTP):** Gives simulated **flood water depth in meters** (`_depth.tif`) across Return Periods (`RP10`, `RP20`, `RP50`, `RP75`, `RP100`, `RP200`, `RP500`).
   - **2B: Global Flood Susceptibility Map — GFSM v1 (`30m` resolution, Zenodo `20568218`):** Gives 5 ML flood susceptibility classes (`1..5`) based on terrain + climatology.

**What those two flood options made me ask:**
> "2A is how much water will be accumulated if flood happens and B is how likely is a flood will happen right? what we would want is how likely is that the situations will become suitable for flood(the weather) , and how much water will be accumulated. is that what flood risk is ?"
>
> "landslide and flood both happen during monsoon only?"

---

## 6. The Core 3-Layer Mental Model & The "Threshold -> Frequency" Insight

Thinking through *why* terrain, annual climate, and past-few-days/next-few-hours weather are distinct led me to this:

> "i m beginning to think this way:
>
> **Landslides:**
> the presence of a landslide prone slope, makes a road inherently susceptible. how much time in the year the weather conditions support the materialization of that risk is another factor. and rainfall over past few days or forecast over next few weeks just materialize the risk into the probability of a landslide happening in next k hours .
>
> **Floods (Riverine / General):**
> similarly lying low , lying close to a river, having little slope are things which make a road inherently susceptible(risk of sufficient water accumulation). how much time in the year the weather conditions support the materialization of that risk is another factor(risk of flood) and rainfall over past few days or forecast over next few weeks just materialize the risk into the probability of the road getting flooded in next k hours . how much water is accumulated is how much disastrous it will be.
>
> **Flash Floods:**
> flash floods are heavy rainfall in short time that leads to water accumulation (risk of high rainfall(how likely is a very high rainfall sometime in the year) and water accumulation we have already discussed)) and current weather conditions(temp over last few days and things like that(i dont know how this happens tbh) tell how likely is a flash flood in next k hours."

**And then the key clarification on how Factor 1 connects to Factor 2 (for `rate` vs `speed`):**
> "i think factor 2 could benefit from knowing how much water it needs for this specific segment to get flooded and that decided how much rainfall r we looking for . anyway , explain how we are gonna calculate factor 1 and 2 for each road segment for landslide and flood separately and tell me how we are gonna combine factor 1 and factor 2 into a single landslide_risk or flood_risk"
>
> "in case of flood when i said this 'i think factor 2 could benefit from knowing how much water it needs for this specific segment to get flooded and that decided how much rainfall r we looking for' , i didnt mean how strong the flood will be(that would have been osrm speed content , we are designing rate). i meant how much water is needed for this segment to get flooded , once we have found this we can find how many times in a year water on that segment actually does reach that height ."

*(Clarification on why this makes the whole design click:)*
- **How strong/deep the flood is once it happens** is **`speed` content** (slowing down the truck when the road is flooded), NOT `rate` content.
- For **`rate` (`flood_risk` and `landslide_risk`)**, we only care about **how likely / how often in a year this road segment actually gets flooded or hit by a landslide**.
- So **Factor 1 and Factor 2 are NOT two scores multiplied together**:
  1. **Factor 1 (Inherent Segment Susceptibility from DEM + OSM + Susceptibility Raster)** calculates the **Critical Threshold** for this specific road segment:
     - For **Flood**: **How much water ($H_{\text{crit}}$ / rainfall $R_{\text{crit}}$) is needed for *this specific segment* to get flooded** (based on how low it lies relative to the river/basin, how close it is to the river, its embankment/bridge height, and its slope so water accumulates instead of draining away).
     - For **Landslide**: **How much rain/moisture trigger ($R_{\text{crit, slide}}$) is needed for *this specific segment's slope* to fail** (based on the area landslide susceptibility raster + the segment's own DEM slope/relief).
  2. **Factor 2 (Climatological / Hydrological Frequency)** takes that segment's critical threshold and finds **how many times / what probability in a year water or rainfall on that segment actually reaches that threshold**.
  3. **The output of Factor 2 evaluated at Factor 1's threshold IS `flood_risk` (and `landslide_risk`)!**

---

## 7. Updated Plan of Action (12 Steps — Aligned with Both Router & ML Handoff Spec)

1. **Define Unified DEM, Waterway & Raster Features for Both Router & ML Models:**
   - **Flood DEM & Waterway Features (Factor 1):** `tpi_500m_min`, `tpi_2km_min`, `avg_slope`, `twi_proxy`, `dist_to_water_m`, `hand_proxy_m` + OSM structure tags (`highway`, `surface`, `bridge`, `tunnel`).
   - **Landslide DEM Features (100m chunks, Factor 1):** `max_slope_buffer_deg`, `p90_slope_buffer_deg`, `cross_slope_deg`, `min_plan_curvature`, `monsoon_aspect_score`.
   - **Raster & Return-Period Inputs:** 100m ILSM (`probability.tif`) for landslide (`gsi_susceptibility`, `dist_to_high_ls_m`, `high_risk_chunk_count`) + 90m JRC GloFAS Return Period water depths (`RP10`, `RP20`, `RP50`, `RP100`, `RP500`) for flood.
   - **Candidate Gating Flags:** `is_flood_candidate` & `is_landslide_candidate`.

2. **Process Existing DEM (`ner_merit_dem.tif`) & OSM Waterways and Write Physical Features to DB (`road_segments`):**
   - Compute and persist `tpi_500m_min`, `tpi_2km_min`, `avg_slope`, `twi_proxy`, `dist_to_water_m`, `hand_proxy_m`, `max_slope_buffer_deg`, `p90_slope_buffer_deg`, `cross_slope_deg`, `min_plan_curvature`, and `monsoon_aspect_score` in `road_segments`.

3. **Download / Crop the High-Resolution Rasters into `router/data/other_raw/` for Future Use:**
   - Save NER-cropped **100m ILSM (`ner_ilsm_100m_probability.tif`)** and **90m JRC GloFAS Return Period tiles (`ID192_N30_E80` & `ID200_N30_E90` for `RP10..RP500`)** inside `router/data/other_raw/`.

4. **Process Landslide Features (`gsi_susceptibility`, `dist_to_high_ls_m`, `high_risk_chunk_count`, `is_landslide_candidate`) & `landslide_risk` per Segment and Write to DB:**
   - Compute Factor 1 landslide threshold from 100m ILSM + 100m-chunk DEM features and evaluate Factor 2 annual trigger frequency $\rightarrow$ `landslide_risk` $\in [0, 1]$ (`0.0` where `is_landslide_candidate == False`). Write all to `road_segments`.

5. **Process Flood Features (`flood_susceptibility`, `is_flood_candidate`) & `flood_risk` per Segment and Write to DB:**
   - Compute Factor 1 critical water height $H_{\text{crit}}$ (`flood_susceptibility`) from `hand_proxy_m`, `tpi_500m_min`, `twi_proxy`, `avg_slope`, `dist_to_water_m`, and embankment height, and evaluate Factor 2 annual exceedance frequency against the JRC GloFAS Return Period curves (`RP10..RP500`) $\rightarrow$ `flood_risk` $\in [0, 1]$ (`0.0` where `is_flood_candidate == False`). Write all to `road_segments`.

6. **Finalize the Formula for `disaster_proneness` Combining `landslide_risk` and `flood_risk`:**
   - Handle comparable magnitudes (cumulative boost) vs. heavily one-sided magnitudes (dominant risk alone).

7. **Calculate `disaster_proneness` per Segment and Write to DB (`road_segments`).**

8. **Calculate Topological `ease_of_rerouting` per Segment and Write to DB:**
   - Calculate `shared_node_segments_count`, `dist_to_uturn_m`, and `ease_of_rerouting`, and write all 3 to `road_segments`.

9. **Assign `disruption_driven_penalty_score = 0` Initially, Calculate `base_rate` (Replacing `static_risk`), and Write `base_rate` & `current_rate = base_rate` to DB.**

10. **Calculate `base_speed` Based on `ner_truck_profile.lua` and Write `base_speed` & `current_speed = base_speed` to DB.**

11. **Make `osrm-customize` / `webhook.py` Take 4 Columns (`from_node, to_node, speed, rate`) and Send Only Delta / Restored Segments.**

12. **Re-Extract and Partition OSRM on EC2.**

---

## 8. Auditing `ner_truck_profile.lua` & `base_speed`: What We Set Out to Put In vs. What the PBF Actually Has vs. What We Derived

When reviewing `base_speed`, `ner_truck_profile.lua`, and `ease_of_rerouting`, we asked:
1. **What did we ideally set out to model for a 16-tonne logistics truck?**
2. **How much of that information actually exists inside `north-eastern-zone-260907.osm.pbf` (and how much is `NULL`)?**
3. **What did we build/derive from other data sources (90m MERIT DEM + `segments.gpkg` WKB LineString geometry) to fill the gaps?**
4. **What goes into `ner_truck_profile.lua` vs. Python precomputation (`inject_static_risk.py` / `segment_features_mega.csv`)?**

### 8.1 What We Set Out to Model
1. **Hard Passability (Can a truck physically & legally use this road?):**
   - **Road type / legal access:** Exclude footpaths, stairs, cycleways, private roads, and `hgv=no` roads.
   - **Road width:** Is the road wide enough for a `2.5 m` wide truck?
   - **Bridge weight capacity (`is_bridge = 1`):** Can a bridge support a `16.0 t` loaded truck?
   - **Tunnel height clearance (`is_tunnel = 1`):** Can a tunnel clear a `3.8 m` tall truck?
   - **Valid truck escape branches (`ease_of_rerouting`):** When counting alternative branches (`shared_node_segments_count` and `dist_to_uturn_m`), only count roads a truck can genuinely reroute onto (not farm/forest dirt tracks or parking driveways).
2. **Truck-Aware Speed & Honest ETA (What slows a truck down without faking risk?):**
   - **Slope (Climbing & Descending):** Steep grades slow a loaded truck down both uphill (power-to-weight) and downhill (low-gear engine/exhaust braking).
   - **Road Material / Surface:** Paved asphalt highways are fast; gravel/dirt/unpaved roads are significantly slower.
   - **Curvature (Turns & Switchbacks):** Winding mountain bends and hairpins within a road segment require continuous braking, plus sharp turns at intersections.

---

### 8.2 PBF Data Audit Across All `585,821` NER Road Segments
Auditing `north-eastern-zone-260907.osm.pbf` (`285,323` highway ways $\rightarrow$ `585,821` physical segments) revealed the exact coverage vs. `NULL` rates:

| Feature / Requirement | Raw OSM PBF Tag(s) | Present in PBF (`585,821` segs) | **NULL in PBF** | Verdict & How We Handle It |
| :--- | :--- | :---: | :---: | :--- |
| **Road Class** | `highway` | **`585,821` (`100.00%`)** | **`0.00%` (`0`)** | **100% available in PBF.** Primary backbone for passability filter, baseline speed, and surface/width inference. |
| **Directionality** | `oneway` | **`585,821` (`100.00%`)** | **`0.00%` (`0`)** | **100% available in PBF** (defaults to bidirectional `"no"` when omitted). |
| **Bridge & Tunnel Flags** | `bridge`, `tunnel` | `13,132` bridges (`2.24%`), `402` tunnels (`0.07%`) | **`0.00%` (`0`)** | **100% available in PBF** on structural spans. |
| **Legal Truck Access** | `access`, `motor_vehicle`, `hgv` | `1,389` ways excluded in PBF + `981` segs (`0.17%`) | **`99.83%` (`584,840`)** | Kept in Lua as hard exclusion when tagged; missing means public road. |
| **Posted Speed Limit** | `maxspeed` | `3,221` (`0.55%`) | **`99.45%` (`582,600`)** | **99.45% NULL in PBF.** Cannot rely on `maxspeed` alone; must use `HIGHWAY_SPEED[highway]` baseline + physical modifiers, using `maxspeed` only as an upper cap when present. |
| **Road Material / Surface** | `surface` (`tracktype`, `smoothness`) | `42,785` (`7.30%`)<br>(`tracktype`: `0.06%`, `smoothness`: `0.01%`) | **`92.70%` (`543,036`)** | **92.70% NULL in PBF.** Use explicit `surface` tag where present (`7.30%`), and infer fallback from `highway` class for the remaining `92.70%` (`trunk/primary/secondary/tertiary` $\rightarrow 1.0\times$ paved; `unclassified/residential` $\rightarrow 0.90\times$ semi-paved; `track` $\rightarrow$ unpaved). |
| **Road Width / Lanes** | `width`, `maxwidth`, `lanes` | `width`: **`32` (`0.01%`)**<br>`lanes`: `8,259` (`1.41%`)<br>`maxwidth`: `0` (`0.00%`) | **`99.99%` (`585,789`)** for `width`<br>**`98.59%`** for `lanes` | Almost completely NULL in PBF. Kept `maxwidth < 2.5m` check in Lua + `lanes=1` (`0.85×`) penalty on main roads when present; width capability is otherwise governed by `highway` class (`track` and `service` excluded from main rerouting). |
| **Bridge Weight Limit** | `maxweight` | `1` way excluded in PBF; **`0` on `13,132` remaining bridges** | **`100.00%` (`585,821`)** | **100% NULL on remaining bridges in PBF.** Kept `maxweight < 16t` check in Lua for completeness. |
| **Tunnel Height Limit** | `maxheight` | `6` ways excluded in PBF; `3` on `402` remaining tunnels (`103` segs total, `0.02%`) | **`99.98%` (`585,718`)** | **99.98% NULL in PBF.** Kept `maxheight < 3.8m` check in Lua for the 9 tagged ways. |

---

### 8.3 What We Built & Derived From Other Data Sources (`0.00%` NULLs)
Because the raw PBF tags for speed, slope, and winding geometry are either missing (`99.45%` NULL `maxspeed`) or unrepresented in OSM tags, we derived the missing physical speed factors with **100% coverage (`0%` NULLs)** across all `585,821` segments:

| Derived Feature | Data Source Used | Coverage (`585,821` segs) | How It Is Computed & Used |
| :--- | :--- | :---: | :--- |
| **`avg_slope` (deg)** | **90m MERIT DEM (`ner_merit_dem.tif`)** sampled along every segment's vertices | **`100.00%` (`0%` NULL)** | Computes mean terrain slope $\theta$ (in degrees) along each segment. Used for the **Slope Speed Factor $f_{\text{slope}}(\theta) \in [0.40, 1.00]$**:<br>$f_{\text{slope}}(\theta) = \text{clip}(1.0 - 0.06 \cdot \max(\theta - 2.0, 0.0),\, 0.40,\, 1.00)$<br>Slows trucks down on hilly ($2^\circ\text{–}5^\circ$) and steep mountain grades ($>5^\circ$) for both uphill climbing and downhill braking. |
| **`curvature_deg_per_km` ($\kappa$)** | **WKB `LineString` vertex geometry in `segments.gpkg`** (derived from PBF node coordinates) | **`100.00%` (`0%` NULL)** | Sums absolute horizontal deflection angles $\sum |\Delta \psi_i|$ across all internal vertices of a segment divided by segment length in km ($\text{deg/km}$). Used for the **In-Segment Curvature Speed Factor $f_{\text{curvature}}(\kappa) \in [0.65, 1.00]$**:<br>$f_{\text{curvature}}(\kappa) = \text{clip}(1.0 - 0.0012 \cdot \max(\kappa - 30.0, 0.0),\, 0.65,\, 1.00)$<br>Captures winding mountain switchbacks *inside* a segment between intersections. |
| **`disaster_proneness` ($D \in [0, 1]$)** | **90m MERIT DEM + OSM Waterways + 100m ILSM Landslide Raster + 90m JRC GloFAS Flood Rasters (`RP10..RP500`)** | **`100.00%` (`0%` NULL)** | Combines segment-specific `landslide_risk` and `flood_risk` via the dominance-gated cumulative formula (Steps 4–7). |
| **Truck-Valid `ease_of_rerouting` ($E \in [0, 1]$)** | **Road Topology Graph (`from_node_id`, `to_node_id`, `oneway`, `length_m`, `highway`)** | **`100.00%` (`0%` NULL)** | Counts `shared_node_segments_count` and multi-source Dijkstra `dist_to_uturn_m` **restricting valid escape branches to truck-capable roads** (excluding `track` and `service` ways from acting as highway escape branches). |

---

### 8.4 Exact Division of Responsibilities: What Goes Into `ner_truck_profile.lua` vs. Python Precomputation

#### A. Python Precomputation (`step8`, `step9`, `step10`, and `inject_static_risk.py`)
1. Computes the 4-layer truck-aware **`base_speed`** (`km/h`) for each of the `585,821` segments:
   $$\text{base\_speed} = \text{clip}\Big(v_{\text{highway}} \times f_{\text{surface}} \times f_{\text{slope}}(\text{avg\_slope}) \times f_{\text{curvature}}(\kappa),\, 5.0,\, 75.0\Big)$$
2. Computes **`base_rate`** from `base_speed`, `disaster_proneness` ($D$), and truck-valid `ease_of_rerouting` ($E$), plus `track`/`service` routing avoidance penalty (`2.5×` weight multiplier on `track`/`service` so trucks only use them for first/last-mile access, never as a shortcut):
   $$\text{effective\_risk} = \text{clip}\big(D \cdot (0.75 + 0.25 \cdot (1 - E)),\, 0.0,\, 1.0\big)$$
   $$\text{base\_rate} = \frac{\text{base\_speed} / 3.6}{\big(1.0 + 3.0 \cdot \text{effective\_risk}^2\big) \cdot P_{\text{class}}}$$
   where $P_{\text{class}} = 2.5$ if `highway in ("track", "service")` else $1.0$.
3. Injects way-level tags **`base_truck_speed`** (`km/h`), **`base_terrain_risk`** (`effective_risk`), **`avg_slope_deg`**, and **`curvature_deg_per_km`** into `ner_tagged.osm.pbf` for `osrm-extract`, AND writes segment-level `(from_node_id, to_node_id, base_speed, base_rate)` for `osrm-customize` and PostgreSQL `road_segments`.

#### B. `profiles/ner_truck_profile.lua` (Executed by `osrm-extract`)
1. **Hard Exclusions (`process_way`):**
   - Rejects non-highway ways and non-vehicular classes (`footway`, `path`, `steps`, `cycleway`, etc.).
   - Rejects impassable `service` subtypes (`parking_aisle`, `driveway`, `alley`, `emergency_access`).
   - Rejects legal/dimension blocks (`access=no|private|customers`, `motor_vehicle=no|private`, `vehicle=no`, `hgv=no|prohibited`, `goods=no`, `maxweight < 16t`, `maxheight < 3.8m`, `maxwidth < 2.5m`, `maxlength < 12m`).
2. **Speed (`forward_speed` / `backward_speed`):**
   - If precomputed `base_truck_speed` tag is present on the way (injected from DEM + curvature + surface + highway), uses it directly; otherwise falls back to the Lua `HIGHWAY_SPEED` + `maxspeed` + `surface` + `lanes=1` calculation.
3. **Rate (`forward_rate` / `backward_rate`):**
   - Computes `risk_multiplier = (1.0 + RISK_WEIGHT_SCALE * risk^2) * class_penalty` (where `class_penalty = 2.5` for `track`/`service` and `1.0` otherwise) and sets `rate = (speed_kmh / 3.6) / risk_multiplier`.
4. **Intersection Turn Penalties (`process_turn`):**
   - Adds `+5s` ($\ge 60^\circ$), `+15s` ($\ge 90^\circ$), and `+60s` ($\ge 170^\circ$ U-turn) at graph node transitions between segments.

