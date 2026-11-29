package main

import (
	"context"
	"encoding/json"

	"net/http"
	"time"
)

type annualInput struct {
	History struct {
		Year   int
		Months [][][2]float64
	}
	Watts    float64
	Location energyLocation
	System   energySystem
	Scene    ExposureScene
	Layouts  [][][4][3]float64
}
type annualTotal struct {
	Year          int     `json:"year"`
	AnnualPoa     float64 `json:"annualPoa"`
	AC            float64 `json:"acKwh"`
	DC            float64 `json:"dcKwh"`
	Shade         float64 `json:"shadeLossKwh"`
	Raw           float64 `json:"rawDcKwh"`
	ShadeFraction float64 `json:"shadeFraction"`
}

func annualEnergy(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	var in annualInput
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 2<<20)).Decode(&in) != nil || in.History.Year < 1940 || in.History.Year > 2100 || len(in.History.Months) != 12 || !in.Location.valid() || len(in.Layouts) < 1 || len(in.Layouts) > 30 {
		http.Error(w, "Invalid annual scenario", 422)
		return
	}
	// Bound request cost across layouts as well as per individual scene.
	budget := 0
	for _, panels := range in.Layouts {
		in.Scene.Panels = panels
		budget += len(panels)
		if !in.Scene.Validate() || in.System.validate(in.Watts, len(panels)) != nil || budget > 60 {
			http.Error(w, "Invalid annual layout", 422)
			return
		}
	}
	type step struct {
		sun              SunPosition
		gti, dni, weight float64
	}
	var steps []step
	var norm float64
	lat, lon := in.Location.Lat, in.Location.Lon
	for m, hours := range in.History.Months {
		if len(hours) != 24 {
			http.Error(w, "Invalid radiation history", 422)
			return
		}
		month := time.Month(m + 1)
		weight := float64(time.Date(in.History.Year, month+1, 0, 0, 0, 0, 0, time.UTC).Day())
		day := time.Date(in.History.Year, month, 15, 0, 0, 0, 0, time.UTC)
		for hour, pair := range hours {
			// Open-Meteo labels irradiance by the end of its UTC averaging interval.
			begin := day.Add(time.Duration(hour-1) * time.Hour)
			gti, dni := pair[0], pair[1]
			if gti < 0 || dni < 0 || gti > 3500 || dni > 3500 {
				http.Error(w, "Invalid radiation history", 422)
				return
			}
			norm += gti * weight
			if gti <= 0 {
				continue
			}
			for j := 0; j < 4; j++ {
				steps = append(steps, step{solarPosition(begin.Add(time.Duration(450+900*j)*time.Second), lat, lon), gti, dni, weight * .25})
			}
		}
	}
	if norm <= 0 {
		http.Error(w, "No annual radiation", 422)
		return
	}

	totals := make([]annualTotal, len(in.Layouts))
	// Alternative layouts must never cast shadows onto each other.
	accumulated := make([]energyResult, len(in.Layouts))
	for i, layout := range in.Layouts {
		scene := in.Scene
		scene.Panels = layout
		if err := scene.prepareVisibility(ctx); err != nil {
			http.Error(w, "Canceled", 408)
			return
		}
		params := energyInput{Watts: in.Watts, System: in.System, Scene: scene}
		accumulated[i].Loss = map[string]float64{}
		row := energyHour{Duration: 1, Panels: make([]energyPanel, len(layout))}
		for _, step := range steps {
			exposure, err := scene.expose(ctx, step.sun, 6, false)
			if err != nil {
				http.Error(w, "Canceled", 408)
				return
			}
			integrateStep(&params, &accumulated[i], &row, step.gti, step.dni, step.weight, exposure)
		}
	}
	for i, total := range accumulated {
		totals[i] = annualTotal{Year: in.History.Year, AnnualPoa: norm / 1000, AC: total.AC, DC: total.DC, Shade: total.Shade, Raw: total.Raw}
		if total.Raw > 0 {
			totals[i].ShadeFraction = total.Shade / total.Raw
		}
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(totals)
}
