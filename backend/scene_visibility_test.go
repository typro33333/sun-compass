package main

import (
	"context"
	"math"
	"testing"
)

func TestStackedPanelsAndVisibleSky(t *testing.T) {
	lower := [4][3]float64{{-1, 1, -1}, {1, 1, -1}, {1, 1, 1}, {-1, 1, 1}}
	upper := lower
	for i := range upper {
		upper[i][1] += .5
		upper[i][0] += 1
	}
	scene := ExposureScene{GeometryShading: true, Panels: [][4][3]float64{lower, upper}}
	if err := scene.prepareVisibility(context.Background()); err != nil {
		t.Fatal(err)
	}
	e := scene.Exposure(SunPosition{Altitude: 90}, 6)
	if e.Panels[0].LitFraction != .5 || e.Panels[1].LitFraction != 1 || scene.sky[0] >= 1 || scene.sky[0] <= 0 || scene.sky[1] != 1 {
		t.Fatal(e, scene.sky)
	}
}
func TestBypassAndSeriesMismatch(t *testing.T) {
	scene := ExposureScene{Panels: make([][4][3]float64, 2)}
	inv := energyInverter{MpptCount: 1, MpptMinV: 10, MpptMaxV: 100, MpptMaxA: 20}
	in := energyInput{System: energySystem{String: &stringSpec{Vmp: 30, Imp: 10, Series: 2, Diodes: 3}, Inverter: inv}, Scene: scene, Watts: 300}
	exposure := ExposureResult{Panels: make([]PanelExposure, 2)}
	for i := range exposure.Panels {
		cells := make([]bool, 36)
		for j := range cells {
			cells[j] = i == 0 || j%6 >= 2
		}
		lit := 1.
		if i == 1 {
			lit = 2. / 3
		}
		exposure.Panels[i] = PanelExposure{cells, lit}
	}
	row := energyHour{Panels: make([]energyPanel, 2)}
	power := [30]float64{.3, .2}
	accepted := stringPower(&in, exposure, power, .3, .3, &row)
	if math.Abs(accepted[0]+accepted[1]-.5) > 1e-9 {
		t.Fatal("one bypassed strip", accepted)
	}
	// The daily forecast samples at twice the heatmap resolution.
	for i, panel := range exposure.Panels {
		fine := make([]bool, 12*12)
		for j := range fine {
			fine[j] = panel.Cells[(j/12/2)*6+j%12/2]
		}
		exposure.Panels[i].Cells = fine
	}
	if fine := stringPower(&in, exposure, power, .3, .3, &row); fine != accepted {
		t.Fatal("substring power changed for identical shade at higher resolution", fine, accepted)
	}
	in.System.String.Diodes = 0
	accepted = stringPower(&in, exposure, power, .3, .3, &row)
	if math.Abs(accepted[0]+accepted[1]-.4) > 1e-9 {
		t.Fatal("common series current", accepted)
	}
	inv.MpptMinV = 70
	in.System.Inverter = inv
	accepted = stringPower(&in, exposure, power, .3, .3, &row)
	if accepted[0]+accepted[1] != 0 {
		t.Fatal("short string outside tracker range", accepted)
	}
}

func TestExplicitWiring(t *testing.T) {
	spec := stringSpec{Vmp: 30, Imp: 10, Diodes: 3, Wiring: [][][]int{{{3}}, {{2, 1}}}}
	if !spec.validWiring(3, 2) {
		t.Fatal("valid diagram rejected")
	}
	in := energyInput{Watts: 300, Scene: ExposureScene{Panels: make([][4][3]float64, 3)}, System: energySystem{String: &spec, Inverter: energyInverter{MpptCount: 2, MpptMinV: 40, MpptMaxV: 100, MpptMaxA: 20}}}
	exposure := ExposureResult{Panels: make([]PanelExposure, 3)}
	for i := range exposure.Panels {
		exposure.Panels[i] = PanelExposure{make([]bool, 36), 1}
	}
	row := energyHour{Panels: make([]energyPanel, 3)}
	actual := stringPower(&in, exposure, [30]float64{.3, .3, .3}, .3, 0, &row)
	if actual[2] != 0 || math.Abs(actual[0]+actual[1]-.6) > 1e-9 || row.Panels[2].MPPT != 1 || row.Panels[0].MPPT != 2 {
		t.Fatal(actual, row)
	}
	spec.Wiring[1][0][1] = 3
	if spec.validWiring(3, 2) {
		t.Fatal("duplicated panel accepted")
	}
}
